import { LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";

interface LogoutButtonProps {
  /** "dark" for the navy top bars (default); "light" on white/off-white pages. */
  tone?: "dark" | "light";
}

/**
 * The one Log out button, used in every top bar (applicant pages,
 * Department/Office Head pages and the Transport Office / Super Admin
 * shell) so it is always in the same place and looks the same for every
 * role. Ends the session on the server, then returns to the login page.
 */
export default function LogoutButton({ tone = "dark" }: LogoutButtonProps) {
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
      className={`inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 ${
        tone === "dark"
          ? "border-white/40 text-white hover:bg-white/15 focus-visible:ring-white/70"
          : "border-border bg-white text-text hover:bg-surface focus-visible:ring-primary/40"
      }`}
    >
      <LogOut aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only sm:not-sr-only">Log out</span>
    </button>
  );
}
