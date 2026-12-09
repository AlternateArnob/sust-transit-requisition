import { documentKind } from "@/features/requisitions/utils/applicationView";
import useFileUrl from "@/shared/api/useFileUrl";

interface DocumentThumbProps {
  url: string;
  name?: string | undefined;
}

/**
 * The supporting document as a small fixed preview (96 × 96 px): the picture for an image, the first
 * page for a PDF, a plain tile for anything else, with a link to open it full size.
 */
export default function DocumentThumb({ url, name }: DocumentThumbProps) {
  const objectUrl = useFileUrl(url);
  const kind = documentKind(name);
  const label = name || "document";
  return (
    <div data-view="document" data-kind={kind} className="w-24">
      <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-md border border-form-rule bg-white text-xs text-form-muted">
        {!objectUrl ? (
          <span>Loading…</span>
        ) : kind === "image" ? (
          <img src={objectUrl} alt={label} className="h-full w-full object-cover" />
        ) : kind === "pdf" ? (
          <object
            data={`${objectUrl}#page=1&toolbar=0&navpanes=0`}
            type="application/pdf"
            aria-label={label}
            className="pointer-events-none h-full w-full"
          >
            PDF
          </object>
        ) : (
          <span className="px-2 text-center">File</span>
        )}
      </div>
      {objectUrl ? (
        <a
          href={objectUrl}
          target="_blank"
          rel="noreferrer"
          download={name || undefined}
          className="mt-1 block text-xs font-medium text-primary hover:underline"
        >
          Open full size
        </a>
      ) : null}
    </div>
  );
}
