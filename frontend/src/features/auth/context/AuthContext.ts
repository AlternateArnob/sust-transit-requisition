import { createContext } from "react";

import type { OtpDispatch } from "@/shared/api/types";
import type { SessionUser } from "@/types";

/** The code that was just emailed, kept in memory (never in storage) between the pages that need it. */
export type PendingOtp = OtpDispatch;

export type LoginOutcome =
  | { kind: "session"; user: SessionUser }
  | { kind: "otp-required" }
  /** Signed in for the profile setup only (a first password typed by a Super Admin must be replaced). */
  | { kind: "onboarding" };

export interface AuthContextValue {
  /** True until the first attempt to restore a session from the refresh cookie has finished. */
  isLoading: boolean;
  currentUser: SessionUser | null;
  pendingOtp: PendingOtp | null;
  setPendingOtp: (pending: PendingOtp | null) => void;
  /** An unverified account gets `otp-required` (a code was emailed; see `pendingOtp`), not a session. */
  login: (email: string, password: string) => Promise<LoginOutcome>;
  /** Called with the answer of `POST /auth/otp/verify`: signs the user in for onboarding only. */
  startOnboarding: (onboardingToken: string) => Promise<void>;
  /** Reads the signed-in user again (`GET /auth/me`), e.g. after the profile was saved. */
  reloadUser: () => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
