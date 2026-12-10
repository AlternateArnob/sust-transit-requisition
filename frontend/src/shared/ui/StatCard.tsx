import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";

interface StatCardProps {
  label: string;
  value: number;
  href?: string;
  accent?: "default" | "success" | "warning" | "error";
  /** A Lucide icon for what is counted (decorative). */
  icon?: LucideIcon;
}

const ACCENT_CLASSES: Record<NonNullable<StatCardProps["accent"]>, string> = {
  default: "text-primary",
  success: "text-success",
  warning: "text-warning",
  error: "text-error",
};

const ICON_TINTS: Record<NonNullable<StatCardProps["accent"]>, string> = {
  default: "bg-info-bg text-primary",
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  error: "bg-error-bg text-error",
};

export default function StatCard({
  label,
  value,
  href,
  accent = "default",
  icon: Icon,
}: StatCardProps) {
  const content = (
    <div className="flex h-full items-start justify-between gap-3 rounded-lg border border-border bg-white p-5 transition hover:border-secondary">
      <div>
        <p className="text-sm font-medium text-text-muted">{label}</p>
        <p className={`mt-2 text-3xl font-semibold ${ACCENT_CLASSES[accent]}`}>{value}</p>
      </div>
      {Icon ? (
        <span
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${ICON_TINTS[accent]}`}
        >
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
      ) : null}
    </div>
  );

  if (href) {
    return (
      <Link to={href} className="block h-full">
        {content}
      </Link>
    );
  }

  return content;
}
