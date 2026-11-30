import { getConfirmationSlip, getDutySlipData, generateDutySlip } from "@/shared/api/slips";
import { generateConfirmationSlip } from "./confirmationSlip";
import { generateDutySlipPdf } from "./dutySlip";
import { loadPdfImage } from "./pdfImages";

// Each function asks the server first and draws the PDF only from its answer, so a refusal (wrong
// role, no approved trip yet) throws the server's `ApiError` before anything is downloaded.

/** Applicant, Department Head or Administrator. The server records the download. */
export async function downloadConfirmationSlip(requisitionId: string): Promise<void> {
  const slip = await getConfirmationSlip(requisitionId);
  const signature = slip.signatureUrl ? await loadPdfImage(slip.signatureUrl) : undefined;
  generateConfirmationSlip(slip, signature);
}

/** Administrator: records a new slip, supersedes the previous one and downloads it. */
export async function generateAndDownloadDutySlip(
  requisitionId: string,
  driverId: string,
): Promise<void> {
  generateDutySlipPdf(await generateDutySlip(requisitionId, driverId));
}

/** In-Charge: a copy of the current slip. The server records nothing. */
export async function downloadDriverSlip(requisitionId: string, driverId: string): Promise<void> {
  generateDutySlipPdf(await getDutySlipData(requisitionId, driverId));
}
