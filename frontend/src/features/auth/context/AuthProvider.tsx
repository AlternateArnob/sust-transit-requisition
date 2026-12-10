import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";

import { toSessionUser } from "@/features/auth/utils/sessionUser";
import * as authApi from "@/shared/api/auth";
import { clearAccessToken, getTokenKind, onSessionLost, setAccessToken } from "@/shared/api/client";
import type { SessionUser } from "@/types";

import { AuthContext, type AuthContextValue, type PendingOtp } from "./AuthContext";

type Session = { loading: true; user: null } | { loading: false; user: SessionUser | null };

/**
 * Holds the signed-in user for the whole app. The access token is in memory only
 * (`shared/api/client.ts`); on a page load the session is restored from the httpOnly refresh cookie.
 */
export default function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ loading: true, user: null });
  const [pendingOtp, setPendingOtp] = useState<PendingOtp | null>(null);

  useEffect(() => {
    let active = true;
    // StrictMode runs this twice in development; both calls share one refresh request.
    authApi
      .restoreSession()
      .then((restored) => {
        if (active) setSession({ loading: false, user: toSessionUser(restored.user) });
      })
      .catch(() => {
        if (active) setSession({ loading: false, user: null });
      });
    const stopListening = onSessionLost(() => setSession({ loading: false, user: null }));
    return () => {
      active = false;
      stopListening();
    };
  }, []);

  const startOnboarding = useCallback<AuthContextValue["startOnboarding"]>(
    async (onboardingToken) => {
      setAccessToken(onboardingToken, "onboarding");
      try {
        // The server says what is still missing (`nextStep`); the client does not work it out.
        const { nextStep, ...user } = await authApi.me();
        setSession({ loading: false, user: toSessionUser(user, nextStep) });
        setPendingOtp(null);
      } catch (error) {
        clearAccessToken();
        throw error;
      }
    },
    [],
  );

  const login = useCallback<AuthContextValue["login"]>(
    async (email, password) => {
      const result = await authApi.login(email, password);
      if (result.kind === "otp-required") {
        setPendingOtp(result.dispatch);
        return { kind: "otp-required" };
      }
      if (result.kind === "onboarding") {
        await startOnboarding(result.onboardingToken);
        return { kind: "onboarding" };
      }
      setAccessToken(result.session.accessToken);
      const user = toSessionUser(result.session.user);
      setSession({ loading: false, user });
      return { kind: "session", user };
    },
    [startOnboarding],
  );

  const reloadUser = useCallback(async () => {
    const { nextStep, ...user } = await authApi.me();
    setSession({ loading: false, user: toSessionUser(user, nextStep) });
  }, []);

  const logout = useCallback(async () => {
    // An onboarding session has no refresh cookie to revoke.
    if (getTokenKind() !== "onboarding") await authApi.logout().catch(() => undefined);
    clearAccessToken();
    setPendingOtp(null);
    setSession({ loading: false, user: null });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoading: session.loading,
      currentUser: session.user,
      pendingOtp,
      setPendingOtp,
      login,
      startOnboarding,
      reloadUser,
      logout,
    }),
    [session, pendingOtp, login, startOnboarding, reloadUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
