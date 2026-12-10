import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { PATHS } from "@/app/paths";
import LogoutButton from "@/features/auth/components/LogoutButton";
import useAuth from "@/features/auth/hooks/useAuth";
import NotificationBell from "@/features/notifications/components/NotificationBell";
import SustLogo from "@/shared/ui/SustLogo";

interface NavbarProps {
  title: string;
  /** Opens the sidebar on small screens, where it is hidden by default. */
  onMenuClick: () => void;
}

/** Top bar of the /admin shell: menu button (phones), title, notifications, account menu. */
export default function Navbar({ title, onMenuClick }: NavbarProps) {
  const { currentUser } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the account menu on a click outside it or on Escape.
  useEffect(() => {
    if (!isMenuOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setIsMenuOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isMenuOpen]);

  return (
    <header className="flex h-16 items-center justify-between gap-3 bg-primary px-4 text-white sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-md p-2 hover:bg-white/10 md:hidden"
          aria-label="Open navigation menu"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        <SustLogo badge heightClass="h-8" className="shrink-0" />
        <h1 className="truncate text-lg font-semibold">{title}</h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-4">
        <NotificationBell />

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setIsMenuOpen((current) => !current)}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            className="flex max-w-[12rem] items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-white/10"
          >
            <span className="hidden truncate sm:inline">
              {currentUser?.fullName ?? currentUser?.email ?? "Account"}
            </span>
            <span className="sm:hidden">Account</span>
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              className={isMenuOpen ? "rotate-180" : ""}
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>

          {isMenuOpen ? (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-2 w-48 rounded-lg border border-border bg-white py-1 text-text shadow-lg"
            >
              <Link
                role="menuitem"
                to={PATHS.adminProfile}
                onClick={() => setIsMenuOpen(false)}
                className="block px-4 py-2 text-sm hover:bg-surface"
              >
                Edit Profile
              </Link>
            </div>
          ) : null}
        </div>

        <LogoutButton />
      </div>
    </header>
  );
}
