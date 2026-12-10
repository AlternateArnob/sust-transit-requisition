import type { ReactNode } from "react";

import PublicHeader from "@/app/layout/PublicHeader";

interface AuthShellProps {
  /** Page title, shown in bold uppercase with a rule under it. */
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Small line under the card's content (e.g. "Need an account? Register"). */
  footer?: ReactNode;
}

/**
 * Frame of the Log in, Register and Verify pages: the public header (logo back to the home page,
 * and the other of Log in / Create account, or Log out for a half-finished sign-up), then one
 * white card on the off-white background, styled like the requisition form.
 */
export default function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <PublicHeader />
      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-md rounded-xl border border-form-rule bg-white px-6 py-8 shadow-sm sm:px-9">
          <div className="text-center">
            <h1 className="inline-block border-b-2 border-sust-gold pb-1 font-display text-2xl font-semibold text-primary">
              {title}
            </h1>
            {subtitle ? <p className="mt-3 text-sm text-form-muted">{subtitle}</p> : null}
          </div>

          <div className="mt-7">{children}</div>

          {footer ? (
            <p className="mt-6 border-t border-form-rule pt-5 text-center text-sm text-form-muted">
              {footer}
            </p>
          ) : null}
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-text-muted">
        Shahjalal University of Science and Technology · Transport Office
      </footer>
    </div>
  );
}

/** Red inline message used for sign-in / verification errors. */
export function AuthError({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-md border border-error/30 bg-error-bg px-3 py-2 text-sm text-error"
    >
      {children}
    </p>
  );
}
