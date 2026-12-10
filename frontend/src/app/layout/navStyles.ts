/**
 * One look for every navigation item (top bars and sidebar): quiet grey text, a light grey
 * background on hover, and a soft navy tint for the current page. No underlines: the tint marks
 * where you are, and `aria-current="page"` tells screen readers.
 */
export function navItemClass(active: boolean): string {
  return `inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
    active ? "bg-primary/[0.08] text-primary" : "text-text-muted hover:bg-surface hover:text-text"
  }`;
}

/** Icon inside a navigation item. */
export const NAV_ICON_CLASS = "h-4 w-4 shrink-0";
