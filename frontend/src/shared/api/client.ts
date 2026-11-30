import type { LoginSession } from "./types";

// The one place that talks HTTP to the backend (Part 1 §7, §8.4).
//  - The access token lives only in this module's memory: never in localStorage or a cookie.
//    The refresh token is an httpOnly cookie that JavaScript cannot read.
//  - A 401 UNAUTHENTICATED triggers one refresh and one retry. Several requests failing at the same
//    time share a single refresh (the refresh token rotates, so two at once would revoke each other).

const DEFAULT_API_BASE_URL = "http://localhost:4000/api/v1";

/** `VITE_API_BASE_URL` without a trailing slash; the local backend when it is not set. */
export function apiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return (configured?.trim() ? configured.trim() : DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

export class ApiError extends Error {
  /** HTTP status; 0 when the server could not be reached. */
  readonly status: number;
  readonly code: string;
  /** Field errors for `VALIDATION_ERROR`, extra data (e.g. `retryAfterSeconds`) for other codes. */
  readonly details: unknown;
  readonly requestId: string | undefined;

  constructor(init: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    requestId?: string | undefined;
  }) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.requestId = init.requestId;
  }
}

/** Field errors of a `VALIDATION_ERROR` as `{ fieldName: message }` (first message per field). */
export function fieldErrors(error: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!(error instanceof ApiError) || error.code !== "VALIDATION_ERROR") return result;
  if (!Array.isArray(error.details)) return result;
  for (const item of error.details as Array<{ path?: unknown; message?: unknown }>) {
    if (typeof item.path === "string" && typeof item.message === "string") {
      result[item.path] ??= item.message;
    }
  }
  return result;
}

/** The text to show a person for any error thrown while calling the API. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

// --- Access token (memory only) ----------------------------------------------------------------

/** `onboarding` tokens (right after the OTP step) cannot be refreshed. */
type TokenKind = "access" | "onboarding";

let current: { token: string; kind: TokenKind } | null = null;
const sessionLostListeners = new Set<() => void>();

export function setAccessToken(token: string, kind: TokenKind = "access"): void {
  current = { token, kind };
}

export function clearAccessToken(): void {
  current = null;
}

export const getAccessToken = (): string | null => current?.token ?? null;
export const getTokenKind = (): TokenKind | null => current?.kind ?? null;

/** Called when a refresh fails, so the app can show the signed-out state. Returns an unsubscribe. */
export function onSessionLost(listener: () => void): () => void {
  sessionLostListeners.add(listener);
  return () => {
    sessionLostListeners.delete(listener);
  };
}

// --- Requests ----------------------------------------------------------------------------------

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** A plain object is sent as JSON; a `FormData` is sent as is (file uploads). */
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** `false` for the public endpoints: no bearer token, and no refresh on 401. */
  auth?: boolean;
  /** Adds `X-Requested-With: fetch`, which the cookie endpoints (refresh, logout) require. */
  csrf?: boolean;
  signal?: AbortSignal;
  /** `blob` for files (signatures, documents); everything else is JSON. */
  responseType?: "json" | "blob";
}

function buildUrl(path: string, query: RequestOptions["query"]): string {
  const url = `${apiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${url}?${text}` : url;
}

function toApiError(status: number, payload: unknown): ApiError {
  const error = (payload as { error?: Record<string, unknown> } | null)?.error;
  if (error && typeof error.code === "string" && typeof error.message === "string") {
    return new ApiError({
      status,
      code: error.code,
      message: error.message,
      details: error.details,
      requestId: typeof error.requestId === "string" ? error.requestId : undefined,
    });
  }
  // Not our error format: a proxy page, a gateway timeout, a crashed server.
  return new ApiError({
    status,
    code: `HTTP_${status}`,
    message: `The server could not complete the request (HTTP ${status}). Please try again.`,
  });
}

/** One HTTP call, no retry. Throws `ApiError` for every non-2xx answer and for network failures. */
async function send<T>(path: string, options: RequestOptions, token: string | null): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  if (token && options.auth !== false) headers.Authorization = `Bearer ${token}`;
  if (options.csrf) headers["X-Requested-With"] = "fetch";

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? "GET",
      headers,
      ...(body !== undefined ? { body } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
      credentials: "include",
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message: "Cannot reach the server. Check your connection and try again.",
    });
  }

  if (response.status === 204) return undefined as T;
  if (options.responseType === "blob" && response.ok) return (await response.blob()) as T;

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) throw toApiError(response.status, payload);
  return payload as T;
}

// --- Refresh (single flight) -------------------------------------------------------------------

let refreshInFlight: Promise<LoginSession> | null = null;

/** Exchanges the refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshSession(): Promise<LoginSession> {
  refreshInFlight ??= send<LoginSession>(
    "/auth/refresh",
    { method: "POST", auth: false, csrf: true },
    null,
  )
    .then((session) => {
      setAccessToken(session.accessToken);
      return session;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

/**
 * An authenticated (or, with `auth: false`, public) call. On `401 UNAUTHENTICATED` it refreshes the
 * session once and repeats the call once; if that fails too the error reaches the caller, so there
 * is never a retry loop.
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const tokenUsed = getAccessToken();
  try {
    return await send<T>(path, options, tokenUsed);
  } catch (error) {
    const expired =
      error instanceof ApiError &&
      error.status === 401 &&
      error.code === "UNAUTHENTICATED" &&
      options.auth !== false &&
      getTokenKind() !== "onboarding";
    if (!expired) throw error;

    // Another request may have refreshed the session while this one was in flight.
    const latest = getAccessToken();
    if (latest === null || latest === tokenUsed) {
      try {
        await refreshSession();
      } catch {
        clearAccessToken();
        for (const listener of sessionLostListeners) listener();
        throw error;
      }
    }
    return send<T>(path, options, getAccessToken());
  }
}

const FILE_URL_PREFIX = "/api/v1/";

/**
 * Downloads a file the API links to (`signatureUrl`, `supportingDocumentUrl`: `/api/v1/files/:id`).
 * Those need the bearer token, so they cannot be used as an `<img src>`; fetch the blob instead.
 */
export function fetchFileBlob(fileUrl: string, signal?: AbortSignal): Promise<Blob> {
  const path = fileUrl.startsWith(FILE_URL_PREFIX)
    ? fileUrl.slice(FILE_URL_PREFIX.length - 1)
    : fileUrl;
  return apiRequest<Blob>(path, { responseType: "blob", ...(signal ? { signal } : {}) });
}
