import { Upload } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import Button from "@/shared/ui/Button";

interface SignatureUploadProps {
  /** A newly chosen image, not uploaded yet. */
  file?: File | undefined;
  onChange: (file: File | undefined) => void;
  /** The signature already on the server (an object URL made from the authenticated download). */
  existingUrl?: string | undefined;
  label?: string;
  disabled?: boolean;
  helperText?: string;
}

const ACCEPT = "image/png,image/jpeg";

/** Picks a signature image with a preview. Uploading is done by the page when the form is saved. */
export default function SignatureUpload({
  file,
  onChange,
  existingUrl,
  label = "Upload signature",
  disabled = false,
  helperText,
}: SignatureUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pickedUrl = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file]);
  useEffect(
    () => () => {
      if (pickedUrl) URL.revokeObjectURL(pickedUrl);
    },
    [pickedUrl],
  );
  const preview = pickedUrl ?? existingUrl;

  function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    if (chosen) onChange(chosen);
    event.target.value = "";
  }

  return (
    <div className="flex flex-col gap-2">
      {preview ? (
        <div className="flex items-center gap-3">
          <img
            src={preview}
            alt="Signature preview"
            className="h-16 w-32 rounded border border-border bg-white object-contain"
          />
          <div className="flex flex-col gap-1">
            <Button
              icon={Upload}
              variant="link"
              onClick={() => inputRef.current?.click()}
              disabled={disabled}
            >
              Replace
            </Button>
            {file ? (
              <Button variant="linkDanger" onClick={() => onChange(undefined)} disabled={disabled}>
                {existingUrl ? "Keep current" : "Remove"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
          className="flex h-16 w-44 items-center justify-center rounded-md border border-dashed border-border bg-white text-sm font-medium text-primary hover:bg-surface disabled:cursor-not-allowed disabled:text-text-muted"
        >
          {label}
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        onChange={handleFile}
        disabled={disabled}
        className="hidden"
      />

      {helperText ? <p className="text-xs text-text-muted">{helperText}</p> : null}
    </div>
  );
}
