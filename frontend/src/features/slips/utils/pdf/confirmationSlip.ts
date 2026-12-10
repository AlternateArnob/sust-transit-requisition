import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import type { ConfirmationSlip } from "@/shared/api/slips";

import type { PdfImage } from "./pdfImages";
import {
  drawFooter,
  drawHeader,
  drawInfoRows,
  drawSectionHeading,
  PDF_COLORS,
  tableStyle,
} from "./pdfTheme";

const SIGNATURE_W = 44;
const SIGNATURE_H = 18;

/**
 * Draws the confirmation slip from what the server returned. Nothing is looked up or worked out
 * here: the vehicles and drivers, the statuses and the requester are the server's.
 */
export function buildConfirmationSlip(slip: ConfirmationSlip, signature?: PdfImage): jsPDF {
  const doc = new jsPDF();
  const { requisition, requester } = slip;

  let y = drawHeader(doc, "Confirmation Slip", slip.applicationNo);

  y = drawSectionHeading(doc, "Requester Information", y);

  const infoLines: [string, string][] = [
    ["Requester", requester.name],
    ["Department / Organization", requester.department ?? "—"],
    ["Requisition Type", requisition.requisitionType],
    ["Purpose", requisition.purpose],
    ["Date Range", `${requisition.startDate ?? "—"} to ${requisition.endDate ?? "—"}`],
  ];
  if (requester.contact) infoLines.push(["Contact", requester.contact]);

  y = drawInfoRows(doc, infoLines, y);
  y += 5;

  y = drawSectionHeading(doc, "Journey Details", y);

  const rows = slip.trips.map((trip) => [
    trip.date,
    `${trip.startTime}–${trip.endTime}`,
    trip.vehicle ? `${trip.vehicle.registrationNumber}\n${trip.vehicle.category}` : "—",
    trip.driver ? `${trip.driver.name}\n${trip.driver.phone ?? ""}` : "—",
    (trip.stoppageSequence ?? []).join(" -> ") || trip.route,
    trip.status === "Rejected"
      ? `Rejected\n${trip.rejectionReason ?? ""}${
          trip.rejectionRemarks ? `: ${trip.rejectionRemarks}` : ""
        }`
      : trip.status,
  ]);

  autoTable(doc, {
    ...tableStyle(),
    startY: y,
    head: [["Date", "Time", "Vehicle", "Driver", "Route", "Status"]],
    body: rows,
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== 5) return;
      const status = String(data.cell.raw).split("\n")[0];
      if (status === "Approved" || status === "Completed") {
        data.cell.styles.textColor = PDF_COLORS.success;
      }
      if (status === "Rejected") data.cell.styles.textColor = PDF_COLORS.error;
    },
  });

  if (signature) {
    const tableEnd = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
    let signatureY = (tableEnd ?? y) + 10;
    // Keep the label and the image together: start a new page when they would not fit above the footer.
    if (signatureY + SIGNATURE_H + 12 > doc.internal.pageSize.getHeight() - 20) {
      doc.addPage();
      signatureY = 20;
    }
    y = drawSectionHeading(doc, "Applicant Signature", signatureY);
    doc.addImage(signature.dataUrl, signature.format, 14, y, SIGNATURE_W, SIGNATURE_H);
  }

  drawFooter(doc);
  return doc;
}

export function generateConfirmationSlip(slip: ConfirmationSlip, signature?: PdfImage): void {
  buildConfirmationSlip(slip, signature).save(`confirmation-slip-${slip.applicationNo}.pdf`);
}
