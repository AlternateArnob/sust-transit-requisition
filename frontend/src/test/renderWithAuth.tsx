import { cleanup, render, type RenderResult } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach } from "vitest";

import { AuthContext, type AuthContextValue } from "@/features/auth/context/AuthContext";
import type { SessionUser, UserRole } from "@/types";

// Component tests share one DOM; empty it after each test.
afterEach(() => cleanup());

/** A signed-in user with sensible defaults; override what the test is about. */
export function makeUser(role: UserRole, overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: "u1",
    email: "someone@sust.edu",
    role,
    fullName: "Test User",
    isVerified: true,
    isActive: true,
    hasSignature: true,
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

/** The auth context the app's `AuthProvider` would give, without any network calls. */
export function authValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    isLoading: false,
    currentUser: null,
    pendingOtp: null,
    setPendingOtp: () => undefined,
    login: () => Promise.reject(new Error("login not mocked")),
    startOnboarding: () => Promise.resolve(),
    reloadUser: () => Promise.resolve(),
    logout: () => Promise.resolve(),
    ...overrides,
  };
}

export function renderWithAuth(ui: ReactNode, auth: Partial<AuthContextValue> = {}): RenderResult {
  return render(<AuthContext.Provider value={authValue(auth)}>{ui}</AuthContext.Provider>);
}
