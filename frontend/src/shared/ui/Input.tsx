import type { InputHTMLAttributes } from "react";

import { useFieldContext } from "./fieldContext";
import { controlClass, type ControlVariant, hasOwnWidth } from "./formStyles";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  variant?: ControlVariant;
  invalid?: boolean;
}

/** The app's text input. Inside a `FormField` it takes the field's id and error state. */
export default function Input({
  variant = "default",
  invalid,
  className = "",
  ...rest
}: InputProps) {
  const field = useFieldContext();
  const isInvalid = invalid ?? field?.invalid ?? false;
  return (
    <input
      id={field?.id}
      aria-describedby={field?.describedBy}
      aria-invalid={isInvalid || undefined}
      aria-required={field?.required || undefined}
      {...rest}
      className={`${controlClass(variant, isInvalid, !hasOwnWidth(className))} ${className}`}
    />
  );
}
