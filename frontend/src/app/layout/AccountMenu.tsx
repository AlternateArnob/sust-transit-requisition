import { ChevronDown, LogOut, UserPen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";

const ROLE_LABELS: Record<string, string> = {
  Applicant: "Applicant",
  DepartmentHead: "Department / Office Head",
  TransportInCharge: "Transport In-Charge",
  TransportAdministrator: "Transport Administrator",
  SuperAdmin: "Super Admin",
};

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

interface AccountMenuProps {
  /** Where "Edit profile" leads: the /admin profile page or the applicant profile setup. */
  profilePath: string;
}

/**
 * The signed-in user's menu at the right of the top bar: initials, name and role, with "Edit
 * profile" and "Log out" inside, the usual place for account actions.
 */
export default function AccountMenu({ profilePath }: AccountMenuProps) {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  async function handleLogout() {
    setOpen(false);
    await logout();
    navigate(PATHS.login, { replace: true });
  }

  const name = currentUser?.fullName ?? currentUser?.email ?? "Account";
  const role = currentUser ? (ROLE_LABELS[currentUser.role] ?? currentUser.role) : "";

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 text-sm hover:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white"
        >
          {initialsOf(name)}
        </span>
        <span className="hidden max-w-[10rem] truncate font-medium text-text md:inline">
          {name}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 text-text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-lg border border-border bg-white text-text shadow-lg"
        >
          <div className="border-b border-border px-4 py-3">
            <p className="truncate text-sm font-semibold">{name}</p>
            {currentUser?.email ? (
              <p className="truncate text-xs text-text-muted">{currentUser.email}</p>
            ) : null}
            {role ? <p className="mt-1 text-xs font-medium text-sust-green-dark">{role}</p> : null}
          </div>
          <Link
            role="menuitem"
            to={profilePath}
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface"
          >
            <UserPen aria-hidden="true" className="h-4 w-4 text-text-muted" />
            Edit profile
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleLogout()}
            className="flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-sm text-error hover:bg-error-bg"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Log out
          </button>
        </div>
      ) : null}
    </div>
  );
}
