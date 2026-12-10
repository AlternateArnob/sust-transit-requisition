import { CircleAlert } from "lucide-react";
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
    <div role="alert" className={`flex items-start gap-2 ${ERROR_BANNER_CLASS} ${className}`}>
      <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <p>{content}</p>
    </div>
  );
}
