import { useEffect, useState } from "react";

import { fetchFileBlob } from "./client";

/**
 * An object URL for a file that needs the bearer token (a signature, a document), or `undefined`
 * while it loads or when there is none. The URL is released when the file or the component changes.
 */
export default function useFileUrl(fileUrl: string | undefined): string | undefined {
  const [loaded, setLoaded] = useState<{ source: string; objectUrl: string } | null>(null);

  useEffect(() => {
    if (!fileUrl) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    fetchFileBlob(fileUrl, controller.signal)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ source: fileUrl, objectUrl });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileUrl]);

  return fileUrl && loaded?.source === fileUrl ? loaded.objectUrl : undefined;
}
