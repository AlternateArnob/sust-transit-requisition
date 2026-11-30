import useFileUrl from "@/shared/api/useFileUrl";

// The API serves these files at `/api/v1/files/:id` and wants the bearer token, so they cannot be
// a plain `<a href>` or `<img src>`: `useFileUrl` downloads the blob and hands back an object URL.

/** The supporting document of a requisition: a link once the file has loaded, its name until then. */
export function SupportingDocumentLink({ url, name }: { url: string; name?: string | undefined }) {
  const objectUrl = useFileUrl(url);
  const label = name || "View document";
  return objectUrl ? (
    <a
      href={objectUrl}
      target="_blank"
      rel="noreferrer"
      download={name || undefined}
      className="text-sm font-medium text-primary hover:underline"
    >
      {label}
    </a>
  ) : (
    <span className="text-sm text-form-muted">{label}</span>
  );
}

/** The signature on file for a person, or a note when there is none. */
export function SignatureImage({ url, alt }: { url?: string | undefined; alt: string }) {
  const objectUrl = useFileUrl(url);
  if (!url) return <p className="mt-1 text-sm italic text-form-muted">No signature on file</p>;
  return objectUrl ? (
    <img src={objectUrl} alt={alt} className="mt-1 h-14 max-w-[220px] object-contain" />
  ) : (
    <p className="mt-1 text-sm italic text-form-muted">Loading signature…</p>
  );
}
