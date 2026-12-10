import {
  BadgeCheck,
  Building2,
  Bus,
  CalendarClock,
  CalendarSearch,
  ClipboardList,
  FileUp,
  Gauge,
  IdCard,
  Inbox,
  Landmark,
  LayoutDashboard,
  type LucideIcon,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";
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
  icon: LucideIcon;
}

const DASHBOARD_ITEM: NavItem = { label: "Dashboard", path: PATHS.admin, icon: LayoutDashboard };

const RECOMMENDER_ITEM: NavItem = {
  label: "Request",
  path: PATHS.recommender,
  icon: Inbox,
};

/**
 * One explicit list per role, matching the route guards in router.tsx: a role never sees a link
 * to a page it would be redirected away from.
 */
const TRANSPORT_IN_CHARGE_ITEMS: NavItem[] = [
  DASHBOARD_ITEM,
  { label: "Vehicle", path: PATHS.vehicles, icon: Bus },
  { label: "Driver", path: PATHS.drivers, icon: IdCard },
  { label: "Transport Schedule", path: PATHS.transportSchedule, icon: CalendarClock },
  { label: "Schedule Lookup", path: PATHS.scheduleLookup, icon: CalendarSearch },
  { label: "Requisitions", path: PATHS.requisitions, icon: ClipboardList },
  { label: "Mileage", path: PATHS.mileage, icon: Gauge },
];

const TRANSPORT_ADMINISTRATOR_ITEMS: NavItem[] = [
  DASHBOARD_ITEM,
  { label: "Requisitions", path: PATHS.requisitions, icon: ClipboardList },
];

const SUPER_ADMIN_ITEMS: NavItem[] = [
  DASHBOARD_ITEM,
  { label: "Accounts", path: PATHS.users, icon: UserCog },
  { label: "People", path: PATHS.people, icon: Users },
  { label: "Import people", path: PATHS.importPeople, icon: FileUp },
  { label: "Authorities", path: PATHS.authorities, icon: ShieldCheck },
  { label: "Departments", path: PATHS.departments, icon: Building2 },
  { label: "Offices", path: PATHS.offices, icon: Landmark },
  { label: "Designations", path: PATHS.designations, icon: BadgeCheck },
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
            className="rounded-md p-1 text-text-muted hover:bg-surface hover:text-text"
            aria-label="Close navigation menu"
          >
            <X aria-hidden="true" className="h-5 w-5" />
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
                `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${
                  isActive ? "bg-primary text-white" : "text-secondary hover:bg-surface"
                }`
              }
            >
              <item.icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
}
