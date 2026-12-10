import { generateDutySlip, getConfirmationSlip, getDutySlipData } from "@/shared/api/slips";

import { loadPdfImage } from "./pdfImages";

// Each function asks the server first and draws the PDF only from its answer, so a refusal (wrong
// role, no approved trip yet) throws the server's `ApiError` before anything is downloaded.
//
// The PDF builders (jsPDF and its table plugin, about 380 kB) are imported on demand, so a visit
// that never downloads a slip never loads them.

/** Applicant, Department Head or Administrator. The server records the download. */
export async function downloadConfirmationSlip(requisitionId: string): Promise<void> {
  const [slip, { generateConfirmationSlip }] = await Promise.all([
    getConfirmationSlip(requisitionId),
    import("./confirmationSlip"),
  ]);
  const recommenderSignatureUrl = slip.recommender?.signatureUrl;
  const [requester, recommender] = await Promise.all([
    slip.signatureUrl ? loadPdfImage(slip.signatureUrl) : undefined,
    recommenderSignatureUrl ? loadPdfImage(recommenderSignatureUrl) : undefined,
  ]);
  generateConfirmationSlip(slip, { requester, recommender });
}

/** Administrator: records a new slip, supersedes the previous one and downloads it. */
export async function generateAndDownloadDutySlip(
  requisitionId: string,
  driverId: string,
): Promise<void> {
  const [data, { generateDutySlipPdf }] = await Promise.all([
    generateDutySlip(requisitionId, driverId),
    import("./dutySlip"),
  ]);
  generateDutySlipPdf(data);
}

/** In-Charge: a copy of the current slip. The server records nothing. */
export async function downloadDriverSlip(requisitionId: string, driverId: string): Promise<void> {
  const [data, { generateDutySlipPdf }] = await Promise.all([
    getDutySlipData(requisitionId, driverId),
    import("./dutySlip"),
  ]);
  generateDutySlipPdf(data);
}
