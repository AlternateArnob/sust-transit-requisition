import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

import { buttonClass, buttonIconClass, type ButtonSize, type ButtonVariant } from "./buttonStyles";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** A Lucide icon shown before the label (decorative: the label names the action). */
  icon?: LucideIcon;
  /** A Lucide icon shown after the label, e.g. an arrow for "continue". */
  iconEnd?: LucideIcon;
}

/** The app's standard button: navy primary, outlined secondary, red danger. */
export default function Button({
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  icon: Icon,
  iconEnd: IconEnd,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={`${buttonClass(variant, size)} ${className}`} {...rest}>
      {Icon ? <Icon aria-hidden="true" className={buttonIconClass(size)} /> : null}
      {children}
      {IconEnd ? <IconEnd aria-hidden="true" className={buttonIconClass(size)} /> : null}
    </button>
  );
}
