import {
  ClipboardList,
  FilePlus2,
  Gauge,
  History,
  Inbox,
  LayoutDashboard,
  type LucideIcon,
  UserRound,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import { PATHS } from "@/app/paths";
import LogoutButton from "@/features/auth/components/LogoutButton";
import useAuth from "@/features/auth/hooks/useAuth";
import NotificationBell from "@/features/notifications/components/NotificationBell";
import { useRecommendationsCount } from "@/features/requisitions/hooks/useRecommender";
import SustLogo from "@/shared/ui/SustLogo";
import { isDepartmentHead } from "@/shared/utils/permissions";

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
  /** Which nav item to underline as current. Defaults to whatever the
   *  current URL implies, so pages rarely need to pass it. */
  active?: NavKey;
  title?: string;
}

/**
 * One shared top bar for every applicant-facing page and for the
 * Department / Office Head's whole area. Always at the top of the page
 * (never a sidebar) so navigation stays in the same place everywhere.
 */
export default function ApplicantHeader({ active, title }: ApplicantHeaderProps) {
  const location = useLocation();
  const { currentUser } = useAuth();
  const recommendationsCount = useRecommendationsCount();

  const isHead = isDepartmentHead(currentUser?.role);
  const links = isHead ? HEAD_LINKS : APPLICANT_LINKS;
  const current = active ?? keyFromPath(location.pathname);

  const linkClass = (key: NavKey) =>
    current === key ? "font-semibold underline underline-offset-4" : "hover:underline";

  return (
    <header className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-primary px-6 py-3 text-white">
      <div className="flex items-center gap-3">
        <SustLogo badge heightClass="h-8" />
        <h1 className="text-lg font-semibold">
          {title ? `SUST Transit — ${title}` : "SUST Transit"}
        </h1>
      </div>

      <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {links.map((link) => (
          <Link
            key={link.key}
            to={link.to}
            aria-current={current === link.key ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 ${linkClass(link.key)}`}
          >
            <link.icon aria-hidden="true" className="h-4 w-4 shrink-0 opacity-90" />
            {link.label}
            {link.key === "request" && recommendationsCount > 0 ? (
              <span className="ml-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-primary">
                {recommendationsCount}
              </span>
            ) : null}
          </Link>
        ))}

        <Link
          to={PATHS.profileSetup}
          aria-current={current === "profile" ? "page" : undefined}
          className={`inline-flex items-center gap-1.5 ${linkClass("profile")}`}
        >
          <UserRound aria-hidden="true" className="h-4 w-4 shrink-0 opacity-90" />
          Profile
        </Link>

        <NotificationBell />

        <LogoutButton />
      </nav>
    </header>
  );
}
