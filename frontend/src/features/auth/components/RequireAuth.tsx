import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import { homePathFor } from "@/shared/utils/permissions";
import type { UserRole } from "@/types";

interface RequireAuthProps {
  children: ReactNode;
  /**
   * If provided, only users with one of the listed roles can access the
   * wrapped subtree. Other roles are sent to their own home page.
   */
  roles?: ReadonlyArray<UserRole>;
}

/**
 * Top-level auth guard. Waits for the session to be restored from the refresh cookie, redirects to
 * /login when there is none, to /profile-setup while the server says onboarding is unfinished, and
 * to the user's own home page for role mismatches. A deactivated account never gets a session from the server (login and
 * refresh refuse it), so there is nothing to sign out here.
 */
export default function RequireAuth({ children, roles }: RequireAuthProps) {
  const { currentUser, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-text-muted">
        Loading…
      </div>
    );
  }

  if (!currentUser) {
    return (
      <Navigate to={PATHS.login} replace state={{ from: location.pathname + location.search }} />
    );
  }

  if (currentUser.isActive === false) {
    return (
      <Navigate
        to={PATHS.login}
        replace
        state={{ message: "This account has been deactivated. Contact a Super Admin for access." }}
      />
    );
  }

  if (currentUser.nextStep === "profile-setup" && location.pathname !== PATHS.profileSetup) {
    return <Navigate to={PATHS.profileSetup} replace />;
  }

  if (roles && !roles.includes(currentUser.role)) {
    return <Navigate to={homePathFor(currentUser.role)} replace />;
  }

  return <>{children}</>;
}
