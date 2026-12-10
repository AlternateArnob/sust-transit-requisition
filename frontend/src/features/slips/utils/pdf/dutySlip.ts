import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import type { DutySlipDocument } from "@/shared/api/slips";

import { drawFooter, drawHeader, drawInfoRows, drawSectionHeading, tableStyle } from "./pdfTheme";

/**
 * Draws a duty slip from what the server returned: the generated snapshot (Administrator) or the
 * current allocation (In-Charge download). The reporting location and time come from the server.
 */
export function buildDutySlip(slip: DutySlipDocument): jsPDF {
  const doc = new jsPDF();

  let y = drawHeader(doc, "Duty Slip", slip.applicationNo);

  y = drawSectionHeading(doc, "Driver and Trip Information", y);

  const infoLines: [string, string][] = [
    ["Driver Name", slip.driver.name],
    ["Designation", slip.driver.designation],
  ];
  if (slip.driver.phone) infoLines.push(["Phone", slip.driver.phone]);
  infoLines.push(["Trip Purpose", slip.purpose]);
  if (slip.status === "Superseded") infoLines.push(["Status", "Superseded — see the newer slip"]);

  y = drawInfoRows(doc, infoLines, y);
  y += 5;

  y = drawSectionHeading(doc, "Journey Details", y);

  autoTable(doc, {
    ...tableStyle(),
    startY: y,
    head: [["Date", "Reporting Location", "Reporting Time", "Vehicle", "Route"]],
    body: slip.trips.map((trip) => [
      trip.date,
      trip.reportingLocation,
      trip.reportingTime,
      `${trip.vehicle.registrationNumber}\n${trip.vehicle.category}`,
      trip.route,
    ]),
  });

  drawFooter(doc);
  return doc;
}

export function generateDutySlipPdf(slip: DutySlipDocument): void {
  const driverPart = slip.driver.id ?? slip.driver.name.replace(/\s+/g, "-");
  buildDutySlip(slip).save(`duty-slip-${slip.applicationNo}-${driverPart}.pdf`);
}
