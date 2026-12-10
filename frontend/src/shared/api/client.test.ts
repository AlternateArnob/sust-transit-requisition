import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  apiRequest,
  clearAccessToken,
  fetchFileBlob,
  fieldErrors,
  getAccessToken,
  onSessionLost,
  setAccessToken,
} from "./client";

const API = "http://localhost:4000/api/v1";
const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const unauthenticated = () =>
  reply(401, { error: { code: "UNAUTHENTICATED", message: "Session expired.", requestId: "r1" } });
const session = (accessToken: string) =>
  reply(200, { accessToken, expiresIn: 900, user: { id: "u1" } });

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
function stubFetch(handler: Handler) {
  const mock = vi.fn((url: string, init: RequestInit) => Promise.resolve(handler(url, init)));
  vi.stubGlobal("fetch", mock);
  return mock;
}
const bearerOf = (init: RequestInit) => (init.headers as Record<string, string>).Authorization;

beforeEach(() => clearAccessToken());
afterEach(() => vi.unstubAllGlobals());

describe("errors", () => {
  it("turns the server's error body into an ApiError", async () => {
    stubFetch(() =>
      reply(422, {
        error: {
          code: "VALIDATION_ERROR",
          message: "Check the highlighted fields.",
          details: [{ path: "email", message: "Enter a valid email address" }],
          requestId: "req-9",
        },
      }),
    );
    const error = await apiRequest("/auth/register", { method: "POST", auth: false }).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Check the highlighted fields.",
      requestId: "req-9",
      details: [{ path: "email", message: "Enter a valid email address" }],
    });
  });

  it("still produces a readable error for a non-JSON answer and for an unreachable server", async () => {
    stubFetch(() => new Response("<html>Bad gateway</html>", { status: 502 }));
    expect(await apiRequest("/x", { auth: false }).catch((e) => e)).toMatchObject({
      status: 502,
      code: "HTTP_502",
    });

    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    expect(await apiRequest("/x", { auth: false }).catch((e) => e)).toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });
});

describe("refresh and retry", () => {
  it("sends the bearer token and cookies, and refreshes once on 401 before repeating the call", async () => {
    setAccessToken("old");
    const fetchMock = stubFetch((url, init) => {
      if (url === `${API}/auth/refresh`) return session("new");
      return bearerOf(init) === "Bearer new" ? reply(200, { ok: true }) : unauthenticated();
    });

    await expect(apiRequest("/me")).resolves.toEqual({ ok: true });

    const calls = fetchMock.mock.calls.map(([url, init]) => [url.replace(API, ""), init]);
    expect(calls.map(([path]) => path)).toEqual(["/me", "/auth/refresh", "/me"]);
    expect(calls[0]?.[1]).toMatchObject({ credentials: "include" });
    expect(bearerOf(calls[0]![1] as RequestInit)).toBe("Bearer old");
    expect((calls[1]![1] as RequestInit).headers).toMatchObject({ "X-Requested-With": "fetch" });
    expect(getAccessToken()).toBe("new");
  });

  it("does not loop: a second 401 after a good refresh reaches the caller, with one refresh only", async () => {
    setAccessToken("old");
    const fetchMock = stubFetch((url) =>
      url.endsWith("/auth/refresh") ? session("new") : unauthenticated(),
    );

    await expect(apiRequest("/me")).rejects.toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
    expect(fetchMock).toHaveBeenCalledTimes(3); // call, refresh, one retry
  });

  it("signs the user out when the refresh itself fails", async () => {
    setAccessToken("old");
    const lost = vi.fn();
    const off = onSessionLost(lost);
    stubFetch(() => unauthenticated());

    await expect(apiRequest("/me")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(lost).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBeNull();
    off();
  });

  it("makes concurrent 401s share one refresh", async () => {
    setAccessToken("old");
    let refreshes = 0;
    stubFetch(async (url, init) => {
      if (url.endsWith("/auth/refresh")) {
        refreshes += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return session("new");
      }
      return bearerOf(init) === "Bearer new"
        ? reply(200, { path: url.replace(API, "") })
        : unauthenticated();
    });

    const results = await Promise.all([apiRequest("/a"), apiRequest("/b"), apiRequest("/c")]);
    expect(results).toEqual([{ path: "/a" }, { path: "/b" }, { path: "/c" }]);
    expect(refreshes).toBe(1);
  });

  it("never refreshes an onboarding token or a public call", async () => {
    setAccessToken("onboarding-token", "onboarding");
    const fetchMock = stubFetch(() => unauthenticated());
    await expect(apiRequest("/auth/me")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    clearAccessToken();
    fetchMock.mockClear();
    await expect(apiRequest("/auth/login", { method: "POST", auth: false })).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("profile helpers", () => {
  it("maps validation details to one message per field", () => {
    const error = new ApiError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Validation failed",
      details: [
        { path: "department", message: "Select a department from the list." },
        { path: "department", message: "ignored" },
        { path: "signature", message: "Signature is required." },
      ],
    });
    expect(fieldErrors(error)).toEqual({
      department: "Select a department from the list.",
      signature: "Signature is required.",
    });
    expect(fieldErrors(new Error("x"))).toEqual({});
  });

  it("downloads a /api/v1/files link with the bearer token, under the configured base URL", async () => {
    setAccessToken("tok");
    const mock = stubFetch(() => new Response("png-bytes", { status: 200 }));
    const blob = await fetchFileBlob("/api/v1/files/abc");
    expect(await blob.text()).toBe("png-bytes");
    expect(mock.mock.calls[0]?.[0]).toBe(`${API}/files/abc`);
    expect(bearerOf(mock.mock.calls[0]![1])).toBe("Bearer tok");
  });
});
