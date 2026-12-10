import { Menu } from "lucide-react";

import { PATHS } from "@/app/paths";
import NotificationBell from "@/features/notifications/components/NotificationBell";

import AccountMenu from "./AccountMenu";
import BrandLink from "./BrandLink";

interface NavbarProps {
  /** Opens the sidebar on small screens, where it is hidden by default. */
  onMenuClick: () => void;
}

/** Top bar of the /admin shell: menu button (phones), brand, notifications, account menu. */
export default function Navbar({ onMenuClick }: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-white px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-md p-2 text-text-muted hover:bg-surface hover:text-text md:hidden"
          aria-label="Open navigation menu"
        >
          <Menu aria-hidden="true" className="h-5 w-5" />
        </button>
        <BrandLink />
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        <NotificationBell />
        <AccountMenu profilePath={PATHS.adminProfile} />
      </div>
    </header>
  );
}
