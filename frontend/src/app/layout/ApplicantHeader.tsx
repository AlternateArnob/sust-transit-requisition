import {
  ClipboardList,
  FilePlus2,
  Gauge,
  History,
  Inbox,
  LayoutDashboard,
  type LucideIcon,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import NotificationBell from "@/features/notifications/components/NotificationBell";
import { useRecommendationsCount } from "@/features/requisitions/hooks/useRecommender";
import { isDepartmentHead } from "@/shared/utils/permissions";

import AccountMenu from "./AccountMenu";
import BrandLink from "./BrandLink";
import { NAV_ICON_CLASS, navItemClass } from "./navStyles";

type NavKey =
  "dashboard" | "apply" | "my-requisitions" | "my-mileage" | "request" | "recommended" | "profile";

type NavLinkItem = { key: NavKey; to: string; label: string; icon: LucideIcon };

const APPLICANT_LINKS: NavLinkItem[] = [
  { key: "dashboard", to: PATHS.dashboard, label: "Dashboard", icon: LayoutDashboard },
  { key: "apply", to: PATHS.apply, label: "New Requisition", icon: FilePlus2 },
  {
    key: "my-requisitions",
    to: PATHS.myRequisitions,
    label: "My Requisitions",
    icon: ClipboardList,
  },
  { key: "my-mileage", to: PATHS.myMileage, label: "My Mileage", icon: Gauge },
];

/**
 * A Department / Office Head applies for vehicles like any teacher AND
 * handles requests from their department, so they get one top bar that
 * covers both — no left sidebar anywhere (see AdminLayout). Their
 * Dashboard lives under /admin, which is the Applicant-only /dashboard's
 * equivalent for this role.
 */
const HEAD_LINKS: NavLinkItem[] = [
  { key: "dashboard", to: PATHS.admin, label: "Dashboard", icon: LayoutDashboard },
  { key: "request", to: PATHS.recommender, label: "Request", icon: Inbox },
  { key: "recommended", to: PATHS.recommenderHistory, label: "Recommended by me", icon: History },
  { key: "apply", to: PATHS.apply, label: "New Requisition", icon: FilePlus2 },
  {
    key: "my-requisitions",
    to: PATHS.myRequisitions,
    label: "My Requisitions",
    icon: ClipboardList,
  },
  { key: "my-mileage", to: PATHS.myMileage, label: "My Mileage", icon: Gauge },
];

function keyFromPath(pathname: string): NavKey | undefined {
  if (pathname === PATHS.dashboard || pathname === PATHS.admin) return "dashboard";
  if (pathname.startsWith(PATHS.apply)) return "apply";
  if (pathname.startsWith(PATHS.myRequisitions)) return "my-requisitions";
  if (pathname.startsWith(PATHS.myMileage)) return "my-mileage";
  if (pathname.startsWith(PATHS.recommenderHistory)) return "recommended";
  if (pathname.startsWith(PATHS.recommender)) return "request";
  if (pathname.startsWith(PATHS.profileSetup)) return "profile";
  return undefined;
}

interface ApplicantHeaderProps {
  /** Which nav item to mark as current. Defaults to whatever the current URL implies. */
  active?: NavKey;
}

/**
 * Top bar of every applicant page and of the Department / Office Head's area: brand,
 * notifications and the account menu in the first row, the page links in a second row (they
 * scroll sideways on a phone). Always at the top, never a sidebar, so navigation stays in one
 * place.
 */
export default function ApplicantHeader({ active }: ApplicantHeaderProps) {
  const location = useLocation();
  const { currentUser } = useAuth();
  const recommendationsCount = useRecommendationsCount();

  const links = isDepartmentHead(currentUser?.role) ? HEAD_LINKS : APPLICANT_LINKS;
  const current = active ?? keyFromPath(location.pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <BrandLink />
        <div className="flex items-center gap-1 sm:gap-2">
          <NotificationBell />
          <AccountMenu profilePath={PATHS.profileSetup} />
        </div>
      </div>

      <nav aria-label="Main" className="mx-auto max-w-6xl overflow-x-auto px-4 sm:px-6">
        {/* -ml-3 lines the first link's text up with the logo; its tint extends to the left. */}
        <ul className="-ml-3 flex gap-1 pb-2">
          {links.map((link) => (
            <li key={link.key}>
              <Link
                to={link.to}
                aria-current={current === link.key ? "page" : undefined}
                className={navItemClass(current === link.key)}
              >
                <link.icon aria-hidden="true" className={NAV_ICON_CLASS} />
                {link.label}
                {link.key === "request" && recommendationsCount > 0 ? (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-sust-gold px-1.5 text-[11px] font-semibold text-primary-deep">
                    {recommendationsCount}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
