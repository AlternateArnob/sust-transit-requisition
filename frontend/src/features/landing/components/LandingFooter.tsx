import { Building2, ExternalLink, FilePlus2, LayoutDashboard, LogIn, MapPin } from "lucide-react";
import { Link } from "react-router-dom";

import { PATHS } from "@/app/paths";
import ButtonLink from "@/shared/ui/ButtonLink";
import SustLogo from "@/shared/ui/SustLogo";

import {
  UNIVERSITY_ADDRESS,
  UNIVERSITY_NAME,
  UNIVERSITY_NAME_BN,
  UNIVERSITY_WEBSITE,
} from "../content";

interface LandingFooterProps {
  isAuthenticated: boolean;
  homePath: string;
  canApply: boolean;
}

/** Closing call to action, then contact details and links. */
export default function LandingFooter({ isAuthenticated, homePath, canApply }: LandingFooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer id="contact" className="scroll-mt-24">
      <div className="bg-sust-gold-soft px-4 py-14 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div>
            <h2 className="font-display text-2xl font-semibold text-primary sm:text-3xl">
              Planning a university trip?
            </h2>
            <p className="mt-2 text-text-muted">
              Submit your requisition early and follow it from your dashboard.
            </p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            {canApply ? (
              <ButtonLink to={PATHS.apply} size="lg" icon={FilePlus2}>
                Submit a requisition
              </ButtonLink>
            ) : null}
            {isAuthenticated ? (
              <ButtonLink to={homePath} variant="secondary" size="lg" icon={LayoutDashboard}>
                Go to my dashboard
              </ButtonLink>
            ) : (
              <ButtonLink to={PATHS.login} variant="secondary" size="lg" icon={LogIn}>
                Log in
              </ButtonLink>
            )}
          </div>
        </div>
      </div>

      <div className="bg-primary-deep px-4 pt-14 text-sm text-white/75 sm:px-6">
        <div className="mx-auto grid max-w-6xl gap-10 pb-12 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-3">
              <SustLogo badge heightClass="h-12" />
              <div className="leading-tight">
                <p className="font-display text-lg font-semibold text-white">{UNIVERSITY_NAME}</p>
                <p lang="bn" className="mt-1 text-xs text-white/70">
                  {UNIVERSITY_NAME_BN}
                </p>
              </div>
            </div>
            <p className="mt-5 max-w-sm leading-relaxed">
              The Transport Requisition Management System of the SUST Transport Office, for
              teachers, officers, staff and students of the university.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-sust-gold">
              Transport Office
            </h3>
            <ul className="mt-4 space-y-3">
              <li className="flex gap-2">
                <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-sust-gold" />
                <span>
                  {UNIVERSITY_NAME}
                  <br />
                  {UNIVERSITY_ADDRESS}
                </span>
              </li>
              <li className="flex gap-2">
                <Building2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-sust-gold" />
                <span>For urgent changes to an approved trip, contact the Transport Office.</span>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-sust-gold">
              Links
            </h3>
            <ul className="mt-4 space-y-2">
              <li>
                <a
                  href={UNIVERSITY_WEBSITE}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  University website
                  <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                </a>
              </li>
              {isAuthenticated ? (
                <li>
                  <Link to={homePath} className="hover:text-white">
                    My dashboard
                  </Link>
                </li>
              ) : (
                <>
                  <li>
                    <Link to={PATHS.login} className="hover:text-white">
                      Log in
                    </Link>
                  </li>
                  <li>
                    <Link to={PATHS.register} className="hover:text-white">
                      Create an account
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>
        </div>

        <div className="mx-auto flex max-w-6xl flex-col gap-2 border-t border-white/10 py-6 text-xs text-white/60 sm:flex-row sm:justify-between">
          <p>
            © {year} {UNIVERSITY_NAME}, Sylhet.
          </p>
          <p>Transport Office · Transport Requisition Management System</p>
        </div>
      </div>
    </footer>
  );
}
