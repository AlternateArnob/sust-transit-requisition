import type { SelectHTMLAttributes } from "react";

import { useFieldContext } from "./fieldContext";
import { controlClass, type ControlVariant, hasOwnWidth } from "./formStyles";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  variant?: ControlVariant;
  invalid?: boolean;
  /** Shorthand for the `<option>` list; `children` still works for anything custom. */
  options?: ReadonlyArray<SelectOption | string>;
  /** A first, empty option such as "All statuses" or "Select…". */
  placeholder?: string;
}

/** The app's dropdown. Inside a `FormField` it takes the field's id and error state. */
export default function Select({
  variant = "default",
  invalid,
  options,
  placeholder,
  className = "",
  children,
  ...rest
}: SelectProps) {
  const field = useFieldContext();
  const isInvalid = invalid ?? field?.invalid ?? false;
  return (
    <select
      id={field?.id}
      aria-describedby={field?.describedBy}
      aria-invalid={isInvalid || undefined}
      aria-required={field?.required || undefined}
      {...rest}
      className={`${controlClass(variant, isInvalid, !hasOwnWidth(className))} ${className}`}
    >
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options?.map((option) => {
        const { value, label } =
          typeof option === "string" ? { value: option, label: option } : option;
        return (
          <option key={value} value={value}>
            {label}
          </option>
        );
      })}
      {children}
    </select>
  );
}
