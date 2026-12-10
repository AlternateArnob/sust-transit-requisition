import { LayoutDashboard, LogIn, UserPlus } from "lucide-react";
import { Link } from "react-router-dom";

import { PATHS } from "@/app/paths";
import LogoutButton from "@/features/auth/components/LogoutButton";
import ButtonLink from "@/shared/ui/ButtonLink";
import SustLogo from "@/shared/ui/SustLogo";

const NAV = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#requisition-types", label: "Requisition types" },
  { href: "#who-can-apply", label: "Who can apply" },
  { href: "#contact", label: "Contact" },
];

interface LandingHeaderProps {
  isAuthenticated: boolean;
  homePath: string;
}

/** University bar + white sticky header with the logo, section links and sign-in actions. */
export default function LandingHeader({ isAuthenticated, homePath }: LandingHeaderProps) {
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to={PATHS.home} className="flex min-w-0 items-center gap-3">
            <SustLogo heightClass="h-12" />
            <span className="min-w-0 leading-tight">
              <span className="block font-display text-lg font-semibold text-primary sm:text-xl">
                SUST Transit
              </span>
              <span className="block truncate text-xs text-text-muted sm:text-sm">
                Transport Requisition Management System
              </span>
            </span>
          </Link>

          <nav aria-label="Page sections" className="hidden items-center gap-6 lg:flex">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-sm font-medium text-secondary hover:text-primary"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {isAuthenticated ? (
              <>
                <ButtonLink to={homePath} icon={LayoutDashboard}>
                  Dashboard
                </ButtonLink>
                <LogoutButton tone="light" />
              </>
            ) : (
              <>
                <span className="hidden sm:block">
                  <ButtonLink to={PATHS.register} variant="secondary" icon={UserPlus}>
                    Create account
                  </ButtonLink>
                </span>
                <ButtonLink to={PATHS.login} icon={LogIn}>
                  Log in
                </ButtonLink>
              </>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
