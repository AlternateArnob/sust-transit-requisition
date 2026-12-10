import { Upload, X } from "lucide-react";
import { useRef, useState } from "react";

import Button from "@/shared/ui/Button";
import FormField from "@/shared/ui/FormField";
import { FORM_ERROR_CLASS, FORM_HINT_CLASS, FORM_LABEL_CLASS } from "@/shared/ui/formStyles";
import Textarea from "@/shared/ui/Textarea";

export interface DetailsDraft {
  reason: string;
  /** A document chosen in this session; it is uploaded when the application is saved. */
  file?: File | undefined;
  /** The name of the document already on the server (a draft or returned requisition). */
  existingName?: string | undefined;
}

interface Step4DetailsProps {
  value: DetailsDraft;
  onChange: (next: DetailsDraft) => void;
  errors?: { reason?: string | undefined };
}

const ACCEPT = "application/pdf,image/png,image/jpeg";
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;

/**
 * Reason for requisition (free text) plus an optional supporting document. The chosen file is
 * kept as a `File`; the page uploads it once the application exists on the server.
 */
export default function Step4Details({ value, onChange, errors = {} }: Step4DetailsProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [readError, setReadError] = useState<string | undefined>();
  const shownName = value.file?.name ?? value.existingName;

  function handleField<K extends keyof DetailsDraft>(field: K, nextValue: DetailsDraft[K]) {
    onChange({ ...value, [field]: nextValue });
  }

  function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_DOCUMENT_BYTES) {
      setReadError("File must be 5 MB or smaller.");
      return;
    }
    setReadError(undefined);
    onChange({ ...value, file });
  }

  /** Drops a file chosen in this session; the document already on the server stays. */
  function handleRemove() {
    onChange({ ...value, file: undefined });
    setReadError(undefined);
  }

  return (
    <section className="space-y-4">
      <FormField variant="form" label="Reason for vehicle requisition" error={errors.reason}>
        <Textarea
          variant="form"
          value={value.reason}
          onChange={(event) => handleField("reason", event.target.value)}
          rows={4}
          placeholder="Briefly describe why the vehicle is needed"
        />
      </FormField>

      <div>
        <label className={FORM_LABEL_CLASS}>Supporting document (optional)</label>

        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-form-dashed bg-form-band px-4 py-3">
          <span
            className={`min-w-0 flex-1 truncate text-sm ${
              shownName ? "text-form-ink" : "text-form-placeholder"
            }`}
          >
            {shownName ?? "No file chosen"}
          </span>

          {value.file ? (
            <Button icon={X} variant="linkDanger" onClick={handleRemove}>
              Remove
            </Button>
          ) : null}

          <Button icon={Upload} variant="secondary" onClick={() => inputRef.current?.click()}>
            {shownName ? "Replace" : "Browse"}
          </Button>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          onChange={handleFile}
          className="hidden"
        />

        <p className={FORM_HINT_CLASS}>Accepted formats: PDF, PNG, JPG (max 5 MB).</p>

        {readError ? <p className={FORM_ERROR_CLASS}>{readError}</p> : null}
      </div>
    </section>
  );
}
