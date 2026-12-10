import { LayoutDashboard, LogIn, UserPlus } from "lucide-react";
import { useLocation } from "react-router-dom";

import { PATHS } from "@/app/paths";
import LogoutButton from "@/features/auth/components/LogoutButton";
import useAuth from "@/features/auth/hooks/useAuth";
import ButtonLink from "@/shared/ui/ButtonLink";
import { homePathFor } from "@/shared/utils/permissions";

import BrandLink from "./BrandLink";
import { navItemClass } from "./navStyles";

/** Section links of the landing page. */
const SECTIONS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#requisition-types", label: "Requisition types" },
  { href: "#who-can-apply", label: "Who can apply" },
  { href: "#contact", label: "Contact" },
];

interface PublicHeaderProps {
  /** The landing page lists its own sections; other public pages do not. */
  showSections?: boolean;
}

/**
 * Header of the public pages (landing, log in, register, email verification). The logo goes home;
 * on the right is the next sensible step: the other of "Log in" / "Create account", or the
 * dashboard for someone signed in, or Log out for someone stuck before finishing sign-up.
 */
export default function PublicHeader({ showSections = false }: PublicHeaderProps) {
  const { currentUser, isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const onLogin = pathname === PATHS.login;
  const onRegister = pathname === PATHS.register;
  // Signed in but not finished (verification or profile still to do): only Log out makes sense.
  const unfinished = isAuthenticated && Boolean(currentUser?.nextStep);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <BrandLink />

        {showSections ? (
          <nav aria-label="Page sections" className="hidden items-center gap-1 lg:flex">
            {SECTIONS.map((item) => (
              <a key={item.href} href={item.href} className={navItemClass(false)}>
                {item.label}
              </a>
            ))}
          </nav>
        ) : null}

        <div className="flex shrink-0 items-center gap-2">
          {unfinished ? (
            <LogoutButton />
          ) : isAuthenticated ? (
            <ButtonLink to={homePathFor(currentUser?.role)} icon={LayoutDashboard}>
              Dashboard
            </ButtonLink>
          ) : (
            <>
              {onRegister ? null : (
                <span className={onLogin ? "" : "hidden sm:block"}>
                  <ButtonLink to={PATHS.register} variant="secondary" icon={UserPlus}>
                    Create account
                  </ButtonLink>
                </span>
              )}
              {onLogin ? null : (
                <ButtonLink to={PATHS.login} icon={LogIn}>
                  Log in
                </ButtonLink>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
