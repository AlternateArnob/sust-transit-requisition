import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import type { DutySlipDocument } from "@/shared/api/slips";

import {
  afterTable,
  drawFields,
  drawFooter,
  drawHeader,
  drawSectionHeading,
  drawSignatures,
  drawSupersededNotice,
  pdfDate,
  pdfText,
  tableStyle,
} from "./pdfTheme";

/**
 * Draws a duty slip from what the server returned (the generated snapshot for the Administrator,
 * the current allocation for an In-Charge download) in the same layout as the confirmation slip:
 * masthead, driver, requisition, journey, signatures. A superseded slip says so under the masthead
 * and across every page (FRD §21).
 */
export function buildDutySlip(slip: DutySlipDocument): jsPDF {
  const doc = new jsPDF();
  const superseded = slip.status === "Superseded";

  let y = drawHeader(doc, "Duty Slip", { applicationNo: slip.applicationNo, status: slip.status });
  if (superseded) y = drawSupersededNotice(doc, y);

  y = drawSectionHeading(doc, "Driver Information", y);
  y = drawFields(
    doc,
    [
      { label: "Driver name", value: slip.driver.name },
      { label: "Designation", value: slip.driver.designation },
      { label: "Mobile number", value: slip.driver.phone },
    ],
    y,
  );

  y = drawSectionHeading(doc, "Requisition Details", y);
  y = drawFields(
    doc,
    [
      { label: "Application No.", value: slip.applicationNo },
      { label: "Assigned days", value: String(slip.trips.length) },
      { label: "Purpose", value: slip.purpose, wide: true },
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
    head: [["#", "Date", "Time", "Reporting", "Route / stops", "Vehicle"]],
    body: slip.trips.map((trip, index) => [
      String(index + 1),
      pdfDate(trip.date),
      `${trip.startTime}–${trip.endTime}`,
      `${pdfText(trip.reportingLocation)}\nat ${trip.reportingTime}`,
      pdfText(trip.route),
      `${trip.vehicle.registrationNumber}\n${trip.vehicle.category}`,
    ]),
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 22 },
      2: { cellWidth: 24 },
    },
  });
  y = afterTable(doc, y);

  // Signed by hand on the printed copy.
  y = drawSectionHeading(doc, "Signatures", y);
  drawSignatures(
    doc,
    [
      { label: "Driver's signature", name: slip.driver.name },
      { label: "Issued by", name: "Transport Administrator" },
    ],
    y,
  );

  drawFooter(doc, {
    generatedAt: slip.generatedAt,
    ...(superseded ? { watermark: "SUPERSEDED" } : {}),
  });
  return doc;
}

export function generateDutySlipPdf(slip: DutySlipDocument): void {
  const driverPart = slip.driver.id ?? slip.driver.name.replace(/\s+/g, "-");
  buildDutySlip(slip).save(`duty-slip-${slip.applicationNo}-${driverPart}.pdf`);
}
