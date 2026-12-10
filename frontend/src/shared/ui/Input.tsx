import type { LucideIcon } from "lucide-react";
import type { InputHTMLAttributes } from "react";

import { useFieldContext } from "./fieldContext";
import { controlClass, type ControlVariant, hasOwnWidth } from "./formStyles";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  variant?: ControlVariant;
  invalid?: boolean;
  /** A Lucide icon inside the field on the left, e.g. `Search` for a search box. */
  icon?: LucideIcon;
}

/** The app's text input. Inside a `FormField` it takes the field's id and error state. */
export default function Input({
  variant = "default",
  invalid,
  className = "",
  icon: Icon,
  ...rest
}: InputProps) {
  const field = useFieldContext();
  const isInvalid = invalid ?? field?.invalid ?? false;
  const fieldProps = {
    id: field?.id,
    "aria-describedby": field?.describedBy,
    "aria-invalid": isInvalid || undefined,
    "aria-required": field?.required || undefined,
  };

  if (!Icon) {
    return (
      <input
        {...fieldProps}
        {...rest}
        className={`${controlClass(variant, isInvalid, !hasOwnWidth(className))} ${className}`}
      />
    );
  }

  // With an icon, the caller's layout classes (width, flex) go on the wrapper; the input fills it.
  return (
    <div className={`relative ${hasOwnWidth(className) ? "" : "w-full"} ${className}`}>
      <Icon
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
      />
      <input {...fieldProps} {...rest} className={`${controlClass(variant, isInvalid)} pl-9`} />
    </div>
  );
}
