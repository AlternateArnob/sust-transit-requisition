import { type ReactNode, useId } from "react";

import { FieldContext } from "./fieldContext";
import {
  type ControlVariant,
  fieldErrorClass,
  fieldHintClass,
  fieldLabelClass,
} from "./formStyles";

interface FormFieldProps {
  label: ReactNode;
  children: ReactNode;
  /** The field's error message; shown under the control and announced to screen readers. */
  error?: string | undefined;
  /** A short help line under the control. */
  hint?: ReactNode;
  required?: boolean;
  /** `form` = the applicant-facing "official form" look; `default` = the admin screens. */
  variant?: ControlVariant;
  className?: string;
}

/**
 * Label + control + hint + error, wired together for accessibility: the control inside (`Input`,
 * `Select`, `Textarea`) picks up the id, `aria-invalid` and `aria-describedby` on its own.
 */
export default function FormField({
  label,
  children,
  error,
  hint,
  required = false,
  variant = "default",
  className = "",
}: FormFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required }}>
      <div className={`flex flex-col ${className}`}>
        <label htmlFor={id} className={fieldLabelClass(variant)}>
          {label}
          {required ? (
            <span aria-hidden="true" className="text-form-seal">
              {" "}
              *
            </span>
          ) : null}
        </label>
        {children}
        {hint ? (
          <p id={hintId} className={fieldHintClass(variant)}>
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} className={fieldErrorClass(variant)}>
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
