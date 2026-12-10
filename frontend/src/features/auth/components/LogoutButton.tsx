import { LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";

/**
 * Log out for pages without the account menu (the email-verification step, where the visitor is
 * signed in but not finished). Ends the session on the server, then returns to the login page.
 */
export default function LogoutButton() {
  const navigate = useNavigate();
  const { logout } = useAuth();

  async function handleLogout() {
    await logout();
    navigate(PATHS.login, { replace: true });
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-border bg-white px-4 text-sm font-medium text-text hover:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <LogOut aria-hidden="true" className="h-4 w-4" />
      Log out
    </button>
  );
}
