import type { TextareaHTMLAttributes } from "react";

import { useFieldContext } from "./fieldContext";
import { controlClass, type ControlVariant, hasOwnWidth } from "./formStyles";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  variant?: ControlVariant;
  invalid?: boolean;
}

/** The app's multi-line input. Inside a `FormField` it takes the field's id and error state. */
export default function Textarea({
  variant = "default",
  invalid,
  className = "",
  rows = 3,
  ...rest
}: TextareaProps) {
  const field = useFieldContext();
  const isInvalid = invalid ?? field?.invalid ?? false;
  return (
    <textarea
      id={field?.id}
      aria-describedby={field?.describedBy}
      aria-invalid={isInvalid || undefined}
      aria-required={field?.required || undefined}
      rows={rows}
      {...rest}
      className={`${controlClass(variant, isInvalid, !hasOwnWidth(className), true)} ${className}`}
    />
  );
}
