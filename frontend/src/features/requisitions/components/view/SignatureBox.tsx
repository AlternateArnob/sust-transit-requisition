import useFileUrl from "@/shared/api/useFileUrl";

interface SignatureBoxProps {
  /** `/api/v1/files/:id`; it needs the bearer token, so it is loaded as a blob. */
  url?: string | undefined;
  name: string;
  /** Shown under the box, e.g. the date it was signed. */
  date?: string | undefined;
  /** What the signature is for, e.g. "Requester". */
  label: string;
}

/**
 * A signature in the same fixed box everywhere: 176 × 72 px, the proportions of the signature on
 * the Confirmation Slip (44 × 18 mm), with the name and date under it.
 */
export default function SignatureBox({ url, name, date, label }: SignatureBoxProps) {
  const objectUrl = useFileUrl(url);
  return (
    <figure data-view="signature" data-label={label} className="m-0 w-44">
      <div className="flex h-[72px] w-44 items-center justify-center rounded-md border border-form-rule bg-white">
        {!url ? (
          <span className="text-xs italic text-form-muted">No signature on file</span>
        ) : objectUrl ? (
          <img
            src={objectUrl}
            alt={`Signature of ${name}`}
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <span className="text-xs italic text-form-muted">Loading signature…</span>
        )}
      </div>
      <figcaption className="mt-1 text-xs text-form-muted">
        <span className="font-medium text-form-ink">{name}</span>
        {date ? <span> · {date}</span> : null}
      </figcaption>
    </figure>
  );
}
