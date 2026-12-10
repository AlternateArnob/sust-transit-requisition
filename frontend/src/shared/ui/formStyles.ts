/**
 * Every Tailwind class string the forms, tables and cards share, so a style change is made once.
 *
 * Two looks exist on purpose:
 *  - `default`: the admin screens (white fields, slate focus ring).
 *  - `form`: the applicant-facing "official form" (requisition, register, profile setup): light grey
 *    fields, navy focus ring, the same palette as the printed slips.
 */

export type ControlVariant = "default" | "form";

const CONTROL_BASE =
  "rounded-md border px-3 text-sm outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-60";

const CONTROL_VARIANTS: Record<ControlVariant, string> = {
  default:
    "border-border bg-white text-text placeholder:text-text-muted focus:border-secondary focus:ring-1 focus:ring-secondary",
  form: "border-form-rule bg-form-field text-form-ink placeholder:text-form-placeholder focus:border-primary focus:bg-white focus:ring-1 focus:ring-primary",
};

const CONTROL_INVALID = "border-error focus:border-error focus:ring-error";

/**
 * Class string for an input, select (one line, 40 px high) or textarea (`multiline`). Full width
 * unless `fullWidth` is false.
 */
export function controlClass(
  variant: ControlVariant = "default",
  invalid = false,
  fullWidth = true,
  multiline = false,
): string {
  return [
    CONTROL_BASE,
    multiline ? "py-2" : "h-10",
    fullWidth ? "w-full" : "",
    CONTROL_VARIANTS[variant],
    invalid ? CONTROL_INVALID : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Whether a caller's classes already set a base width ("w-28", "w-auto"). Then the control does not
 * add `w-full`, because two width utilities on one element would fight. A responsive width alone
 * ("md:w-48") keeps the full width on small screens.
 */
export function hasOwnWidth(className: string): boolean {
  return /(^|\s)w-/.test(className);
}

export function fieldLabelClass(variant: ControlVariant = "default"): string {
  return variant === "form"
    ? "mb-1.5 block text-[13px] font-medium text-form-muted"
    : "mb-1 block text-sm font-medium text-text";
}

export function fieldHintClass(variant: ControlVariant = "default"): string {
  return variant === "form" ? "mt-1 text-xs text-form-muted" : "mt-1 text-xs text-text-muted";
}

export function fieldErrorClass(variant: ControlVariant = "default"): string {
  return variant === "form" ? "mt-1 text-xs text-form-seal" : "mt-1 text-xs text-error";
}

// --- Plain class strings, for markup that is not one of the shared components -----------------

export const FORM_LABEL_CLASS = fieldLabelClass("form");
export const FORM_ERROR_CLASS = fieldErrorClass("form");
export const FORM_HINT_CLASS = fieldHintClass("form");

/** Wrapper of one section of the applicant form (the divider sits under its title). */
export const FORM_SECTION_CLASS = "pt-1";

/** One section of the applicant form: dark bold uppercase title with a light divider beneath. */
export const FORM_SECTION_TITLE_CLASS =
  "border-b border-form-rule pb-2 text-[13px] font-bold uppercase tracking-wide text-form-ink";

export const TABLE_HEAD_CLASS =
  "border-b border-border bg-surface text-xs uppercase tracking-wide text-text-muted";

export const TABLE_CARD_CLASS =
  "overflow-hidden rounded-lg border border-border bg-white shadow-sm";

export const ERROR_BANNER_CLASS =
  "rounded-md border border-error-bg bg-error-bg px-3 py-2 text-sm text-error";

export const EMPTY_STATE_CLASS =
  "rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-text-muted";

/** Filter row above a table: search box and dropdowns in a white card. */
export const FILTER_BAR_CLASS =
  "flex flex-col gap-3 rounded-lg border border-border bg-white p-4 shadow-sm md:flex-row";
