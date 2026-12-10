import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import type { ConfirmationSlip } from "@/shared/api/slips";
import { profileLabel } from "@/shared/utils/profileLabel";
import type { ApplicantProfile } from "@/types";

import type { PdfImage } from "./pdfImages";
import {
  afterTable,
  drawFields,
  drawFooter,
  drawHeader,
  drawSectionHeading,
  drawSignatures,
  pdfDate,
  pdfDateRange,
  type PdfSignature,
  pdfText,
  statusTone,
  tableStyle,
  toneColor,
} from "./pdfTheme";

/** The signatures the server links to, loaded as images (missing or unreadable ones are left out). */
export interface ConfirmationSlipSignatures {
  requester?: PdfImage | undefined;
  recommender?: PdfImage | undefined;
}

const STATUS_COLUMN = 6;

/**
 * Draws the confirmation slip from what the server returned, in the order of the requisition view
 * on screen: masthead, requester, requisition, journey, signatures. Nothing is looked up or worked
 * out here: the vehicles and drivers, the statuses and the requester are the server's.
 */
export function buildConfirmationSlip(
  slip: ConfirmationSlip,
  signatures: ConfirmationSlipSignatures = {},
): jsPDF {
  const doc = new jsPDF();
  const { requisition, requester, recommender } = slip;

  let y = drawHeader(doc, "Confirmation Slip", {
    applicationNo: slip.applicationNo,
    status: requisition.status,
  });

  y = drawSectionHeading(doc, "Requester Information", y);
  y = drawFields(
    doc,
    [
      { label: "Requester", value: requester.name },
      {
        label: "Applicant type",
        value: requester.profile ? profileLabel(requester.profile as ApplicantProfile) : null,
      },
      { label: "Department / Office", value: requester.department },
      { label: "Mobile number", value: requester.contact },
    ],
    y,
  );

  y = drawSectionHeading(doc, "Requisition Details", y);
  y = drawFields(
    doc,
    [
      { label: "Request type", value: requisition.requisitionType },
      { label: "Date", value: pdfDateRange(requisition.startDate, requisition.endDate) },
      { label: "Purpose", value: requisition.purpose, wide: true },
    ],
    y,
  );

  const tripCount = slip.trips.length;
  y = drawSectionHeading(
    doc,
    `Journey Details (${tripCount} ${tripCount === 1 ? "trip" : "trips"})`,
    y,
  );

  autoTable(doc, {
    ...tableStyle(),
    startY: y,
    head: [["#", "Date", "Time", "Route / stops", "Vehicle", "Driver", "Status"]],
    body: slip.trips.map((trip, index) => [
      String(index + 1),
      pdfDate(trip.date),
      `${trip.startTime}–${trip.endTime}`,
      pdfText((trip.stoppageSequence ?? []).join(" -> ") || trip.route),
      trip.vehicle ? `${trip.vehicle.registrationNumber}\n${trip.vehicle.category}` : "—",
      trip.driver ? `${trip.driver.name}${trip.driver.phone ? `\n${trip.driver.phone}` : ""}` : "—",
      trip.status === "Rejected"
        ? `Rejected\n${pdfText(trip.rejectionReason ?? "")}${
            trip.rejectionRemarks ? `: ${pdfText(trip.rejectionRemarks)}` : ""
          }`
        : trip.status,
    ]),
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 22 },
      2: { cellWidth: 24 },
      [STATUS_COLUMN]: { cellWidth: 36 },
    },
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== STATUS_COLUMN) return;
      const status = String(data.cell.raw).split("\n")[0] ?? "";
      data.cell.styles.textColor = toneColor(statusTone(status));
      data.cell.styles.fontStyle = "bold";
    },
  });
  y = afterTable(doc, y);

  y = drawSectionHeading(doc, "Signatures", y);
  const boxes: PdfSignature[] = [
    {
      label: "Requester's signature",
      name: requester.name,
      image: signatures.requester,
      emptyText: "No signature on file",
    },
  ];
  if (recommender) {
    boxes.push({
      label: "Recommended by",
      name: recommender.name,
      detail: recommender.designation,
      image: signatures.recommender,
      emptyText: "No signature on file",
    });
  }
  drawSignatures(doc, boxes, y);

  drawFooter(doc, { generatedAt: slip.generatedAt });
  return doc;
}

export function generateConfirmationSlip(
  slip: ConfirmationSlip,
  signatures?: ConfirmationSlipSignatures,
): void {
  buildConfirmationSlip(slip, signatures).save(`confirmation-slip-${slip.applicationNo}.pdf`);
}
