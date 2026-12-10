import type { RequestOptions } from "./client";
import { apiRequest, clearAccessToken, refreshSession } from "./client";
import type { LoginSession, MeResponse, OnboardingSession, OtpDispatch } from "./types";

// `/auth/*` (Part 1 §12.1). The public calls send no token.

const publicPost = <T>(path: string, body: unknown): Promise<T> =>
  apiRequest<T>(path, { method: "POST", body, auth: false } satisfies RequestOptions);

export const register = (email: string): Promise<OtpDispatch> =>
  publicPost<OtpDispatch>("/auth/register", { email });

export const resendOtp = (email: string): Promise<OtpDispatch> =>
  publicPost<OtpDispatch>("/auth/otp/resend", { email });

export const verifyOtp = (email: string, code: string): Promise<OnboardingSession> =>
  publicPost<OnboardingSession>("/auth/otp/verify", { email, code });

export type LoginResult =
  | { kind: "session"; session: LoginSession }
  | { kind: "otp-required"; dispatch: OtpDispatch }
  | { kind: "onboarding"; onboardingToken: string };

/**
 * An unverified account, or one that never set a password, gets a fresh code instead of a session.
 * An account a Super Admin created, still on the password they typed, gets an onboarding token: it
 * proves who is signing in and opens only the profile setup, where they choose their own password.
 */
export async function login(email: string, password: string): Promise<LoginResult> {
  const result = await publicPost<
    LoginSession | OnboardingSession | (OtpDispatch & { nextStep: "otp" })
  >("/auth/login", {
    email,
    password,
  });
  if ("accessToken" in result) return { kind: "session", session: result };
  if ("onboardingToken" in result) {
    return { kind: "onboarding", onboardingToken: result.onboardingToken };
  }
  return { kind: "otp-required", dispatch: result };
}

/** Restores a session from the refresh cookie (page load). Rejects when there is none. */
export const restoreSession = (): Promise<LoginSession> => refreshSession();

export const me = (): Promise<MeResponse> => apiRequest<MeResponse>("/auth/me");

/** Revokes this browser's refresh token. The local token is cleared even if the call fails. */
export async function logout(): Promise<void> {
  try {
    await apiRequest<void>("/auth/logout", { method: "POST", auth: false, csrf: true });
  } finally {
    clearAccessToken();
  }
}
