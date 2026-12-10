export type ButtonVariant =
  | "primary"
  | "secondary"
  | "danger"
  | "dangerSolid"
  | "success"
  | "link"
  | "linkDanger"
  | "linkWarning"
  | "linkSuccess"
  | "accent"
  | "outlineLight";
export type ButtonSize = "md" | "sm" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-60";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-form-action text-white hover:bg-secondary",
  secondary: "border border-border bg-white text-text hover:bg-surface",
  danger: "border border-error-bg bg-white text-error hover:bg-error-bg/50",
  dangerSolid: "bg-error text-white hover:opacity-90",
  success: "bg-success text-white hover:opacity-90",
  /** Text-only action inside tables and lists ("Edit", "View"). */
  link: "text-primary hover:underline",
  linkDanger: "text-error hover:underline",
  linkWarning: "text-warning hover:underline",
  linkSuccess: "text-success hover:underline",
  /** SUST gold, for the main call to action on a navy background. */
  accent: "bg-sust-gold text-primary-deep shadow-sm hover:bg-sust-gold-light",
  /** Secondary action on a navy background. */
  outlineLight: "border border-white/50 text-white hover:bg-white/10",
};

const SIZES: Record<ButtonSize, string> = {
  md: "h-10 px-4 text-sm",
  sm: "h-8 px-3 text-xs",
  lg: "h-12 px-6 text-base",
};

/** Link-style actions carry no box, so they get no height or padding. */
const LINK_SIZES: Record<ButtonSize, string> = {
  md: "text-sm",
  sm: "text-xs",
  lg: "text-base",
};

/** Class string for anything that must look like a button (e.g. a router Link). */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md"): string {
  const sizes = variant.startsWith("link") ? LINK_SIZES : SIZES;
  return `${BASE} ${VARIANTS[variant]} ${sizes[size]}`;
}

/** Icon size inside a button: 14 px for small buttons, 16 px for normal ones, 18 px for large. */
export function buttonIconClass(size: ButtonSize = "md"): string {
  return size === "sm"
    ? "h-3.5 w-3.5 shrink-0"
    : size === "lg"
      ? "h-[18px] w-[18px] shrink-0"
      : "h-4 w-4 shrink-0";
}
