import { fetchFileBlob } from "@/shared/api/client";

export interface PdfImage {
  dataUrl: string;
  format: "PNG" | "JPEG";
}

function formatOf(type: string): PdfImage["format"] | undefined {
  if (type === "image/png") return "PNG";
  if (type === "image/jpeg" || type === "image/jpg") return "JPEG";
  return undefined;
}

/** Base64 of the bytes, in pieces so a large image does not overflow the argument limit. */
function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(text);
}

/**
 * Downloads a file the API links to (a signature) with the bearer token and returns it in the form
 * jsPDF draws. Returns `undefined` when the file is missing or is not a PNG or JPEG, so the slip is
 * still produced without the image.
 */
export async function loadPdfImage(fileUrl: string): Promise<PdfImage | undefined> {
  try {
    const blob = await fetchFileBlob(fileUrl);
    const format = formatOf(blob.type);
    if (!format) return undefined;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { dataUrl: `data:${blob.type};base64,${toBase64(bytes)}`, format };
  } catch {
    return undefined;
  }
}
