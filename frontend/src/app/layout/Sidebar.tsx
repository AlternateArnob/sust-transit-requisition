import { NavLink } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import {
  isDepartmentHead,
  isSuperAdmin,
  isTransportAdministrator,
  isTransportInCharge,
} from "@/shared/utils/permissions";
import type { UserRole } from "@/types";

interface NavItem {
  label: string;
  path: string;
}

const DASHBOARD_ITEM: NavItem = { label: "Dashboard", path: PATHS.admin };

const RECOMMENDER_ITEM: NavItem = {
  label: "Request",
  path: PATHS.recommender,
};

/**
 * One explicit list per role, matching the route guards in router.tsx: a role never sees a link
 * to a page it would be redirected away from.
 */
const TRANSPORT_IN_CHARGE_ITEMS: NavItem[] = [
  DASHBOARD_ITEM,
  { label: "Vehicle", path: PATHS.vehicles },
  { label: "Driver", path: PATHS.drivers },
  { label: "Transport Schedule", path: PATHS.transportSchedule },
  { label: "Schedule Lookup", path: PATHS.scheduleLookup },
  { label: "Requisitions", path: PATHS.requisitions },
  { label: "Mileage", path: PATHS.mileage },
];

const TRANSPORT_ADMINISTRATOR_ITEMS: NavItem[] = [
  DASHBOARD_ITEM,
  { label: "Requisitions", path: PATHS.requisitions },
];

const SUPER_ADMIN_ITEMS: NavItem[] = [
  DASHBOARD_ITEM,
  { label: "Accounts", path: PATHS.users },
  { label: "People", path: PATHS.people },
  { label: "Import people", path: PATHS.importPeople },
  { label: "Authorities", path: PATHS.authorities },
  { label: "Departments", path: PATHS.departments },
  { label: "Offices", path: PATHS.offices },
  { label: "Designations", path: PATHS.designations },
];

interface SidebarProps {
  /** Phones only: whether the drawer is showing. From `md` up the sidebar is always visible. */
  open: boolean;
  onClose: () => void;
}

function itemsFor(role: UserRole | undefined): NavItem[] {
  if (isTransportInCharge(role)) return TRANSPORT_IN_CHARGE_ITEMS;
  if (isTransportAdministrator(role)) return TRANSPORT_ADMINISTRATOR_ITEMS;
  if (isSuperAdmin(role)) return SUPER_ADMIN_ITEMS;
  if (isDepartmentHead(role)) return [DASHBOARD_ITEM, RECOMMENDER_ITEM];
  return [DASHBOARD_ITEM];
}

export default function Sidebar({ open, onClose }: SidebarProps) {
  const { currentUser } = useAuth();
  const navigationItems = itemsFor(currentUser?.role);

  return (
    <>
      {open ? (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          aria-hidden="true"
          onClick={onClose}
        />
      ) : null}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-56 transform border-r border-border bg-card transition-transform md:static md:z-auto md:translate-x-0 md:transition-none ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-4 md:hidden">
          <span className="text-sm font-semibold text-text">Menu</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded text-xl leading-none text-text-muted hover:text-text"
            aria-label="Close navigation menu"
          >
            ×
          </button>
        </div>
        <nav aria-label="Main" className="space-y-1 p-3">
          {navigationItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === PATHS.admin}
              onClick={onClose}
              className={({ isActive }) =>
                `block rounded-md px-3 py-2 text-sm font-medium ${
                  isActive ? "bg-primary text-white" : "text-secondary hover:bg-surface"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
}
