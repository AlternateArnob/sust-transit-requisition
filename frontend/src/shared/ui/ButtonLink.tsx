import type { LucideIcon } from "lucide-react";
import { Link, type LinkProps } from "react-router-dom";

import { buttonClass, buttonIconClass, type ButtonSize, type ButtonVariant } from "./buttonStyles";

interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  iconEnd?: LucideIcon;
}

/** A router link that looks like a `Button` (navigation, not an action). */
export default function ButtonLink({
  variant = "primary",
  size = "md",
  icon: Icon,
  iconEnd: IconEnd,
  className = "",
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link className={`${buttonClass(variant, size)} ${className}`} {...rest}>
      {Icon ? <Icon aria-hidden="true" className={buttonIconClass(size)} /> : null}
      {children}
      {IconEnd ? <IconEnd aria-hidden="true" className={buttonIconClass(size)} /> : null}
    </Link>
  );
}
