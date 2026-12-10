import type { ReactNode } from "react";

import { errorMessage } from "@/shared/api/client";

import { ERROR_BANNER_CLASS } from "./formStyles";

interface ErrorBannerProps {
  /** The message to show. */
  children?: ReactNode;
  /** Or a caught error (e.g. a query's `error`); its server message is shown. */
  error?: unknown;
  className?: string;
}

/**
 * A red, announced message for a failed request or action. Renders nothing when there is no
 * message, so `<ErrorBanner>{actionError}</ErrorBanner>` needs no surrounding condition.
 */
export default function ErrorBanner({ children, error, className = "" }: ErrorBannerProps) {
  const content: ReactNode = error ? errorMessage(error) : children;
  if (content === null || content === undefined || content === "" || content === false) {
    return null;
  }
  return (
    <p role="alert" className={`${ERROR_BANNER_CLASS} ${className}`}>
      {content}
    </p>
  );
}
