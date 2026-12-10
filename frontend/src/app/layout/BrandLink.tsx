import { Link } from "react-router-dom";

import { PATHS } from "@/app/paths";
import SustLogo from "@/shared/ui/SustLogo";

interface BrandLinkProps {
  /** Hide the "Transport Requisition Management System" line, e.g. in a crowded bar. */
  compact?: boolean;
}

/**
 * Logo and product name at the left of every header. Like on most sites, it always leads to the
 * home (landing) page; signed-in users reach their dashboard from the navigation.
 */
export default function BrandLink({ compact = false }: BrandLinkProps) {
  return (
    <Link
      to={PATHS.home}
      aria-label="SUST Transit — home page"
      className="flex min-w-0 shrink-0 items-center gap-3 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <SustLogo heightClass="h-10" className="shrink-0" />
      <span className="min-w-0 leading-tight">
        <span className="block font-display text-lg font-semibold text-primary">
          SUST Transit
        </span>
        {compact ? null : (
          <span className="hidden truncate text-xs text-text-muted sm:block">
            Transport Requisition Management System
          </span>
        )}
      </span>
    </Link>
  );
}
