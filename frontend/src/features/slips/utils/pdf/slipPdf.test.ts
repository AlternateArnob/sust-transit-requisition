import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchFileBlob } from "@/shared/api/client";
import type { ConfirmationSlip, DutySlipDocument } from "@/shared/api/slips";

import { buildConfirmationSlip } from "./confirmationSlip";
import { buildDutySlip } from "./dutySlip";
import { loadPdfImage } from "./pdfImages";

vi.mock("@/shared/api/client", () => ({ fetchFileBlob: vi.fn() }));
const fetchBlob = vi.mocked(fetchFileBlob);

const confirmation: ConfirmationSlip = {
  slipId: "S1",
  applicationNo: "TRS-2026-042",
  generatedAt: "2026-12-01T05:00:00.000Z",
  requisition: {
    id: "TRS-2026-042",
    requisitionType: "Personal",
    purpose: "Conference travel",
    status: "Partially Approved",
    startDate: "2026-12-10",
    endDate: "2026-12-11",
  },
  requester: {
    name: "Dr. Rahim",
    department: "CSE",
    type: "Personal",
    profile: "Teacher",
    contact: "01700000000",
  },
  trips: [
    {
      tripId: "T1",
      date: "2026-12-10",
      startTime: "09:00",
      endTime: "11:00",
      route: "Campus → Airport",
      stoppageSequence: ["Campus", "Airport"],
      status: "Approved",
      vehicle: { registrationNumber: "SYLHET-11-2233", category: "Car" },
      driver: { name: "Karim Mia", phone: "01800000000" },
    },
    {
      tripId: "T2",
      date: "2026-12-11",
      startTime: "09:00",
      endTime: "11:00",
      route: "Campus → City",
      stoppageSequence: null,
      status: "Rejected",
      vehicle: null,
      driver: null,
      rejectionReason: "Vehicle unavailable",
      rejectionRemarks: "Workshop",
    },
  ],
};

const duty: DutySlipDocument = {
  slipId: null,
  applicationNo: "TRS-2026-042",
  status: "Active",
  generatedAt: "2026-12-01T05:00:00.000Z",
  purpose: "Conference travel",
  driver: { id: "D1", name: "Karim Mia", designation: "Senior Driver", phone: "01800000000" },
  trips: [
    {
      tripId: "T1",
      date: "2026-12-10",
      startTime: "09:00",
      endTime: "11:00",
      route: "Campus → Airport",
      reportingLocation: "Campus",
      reportingTime: "09:00",
      vehicle: { id: "V1", registrationNumber: "SYLHET-11-2233", category: "Car" },
    },
  ],
};

// jsPDF writes the page text uncompressed, so what was drawn can be read from the output.
const textOf = (doc: { output: (type: "arraybuffer") => ArrayBuffer }) =>
  new TextDecoder("latin1").decode(doc.output("arraybuffer"));

describe("confirmation slip PDF", () => {
  it("draws the server's payload: vehicle, driver and the rejection reason", () => {
    const text = textOf(buildConfirmationSlip(confirmation));
    expect(text).toContain("TRS-2026-042");
    expect(text).toContain("Dr. Rahim");
    expect(text).toContain("SYLHET-11-2233");
    expect(text).toContain("Karim Mia");
    // A long status wraps in its column, so its words are checked apart.
    expect(text).toContain("Vehicle unavailable");
    expect(text).toContain("Workshop");
  });

  it("follows the view's layout: status in the masthead, same sections, signatures", () => {
    const text = textOf(buildConfirmationSlip(confirmation));
    expect(text).toContain("PARTIALLY APPROVED");
    for (const heading of [
      "REQUESTER INFORMATION",
      "REQUISITION DETAILS",
      "JOURNEY DETAILS \\(2 TRIPS\\)",
      "SIGNATURES",
    ]) {
      expect(text).toContain(heading);
    }
    expect(text).toContain("10 Dec 2026");
    expect(text).toContain("SUST Transit");
  });

  it("shows the recommender's box when the application was recommended", () => {
    const text = textOf(
      buildConfirmationSlip({
        ...confirmation,
        recommender: { name: "Prof. Head", designation: "Head", department: "CSE" },
      }),
    );
    expect(text).toContain("Recommended by");
    expect(text).toContain("Prof. Head");
  });

  it("prints the stop arrow in a form the PDF font has", () => {
    const text = textOf(buildConfirmationSlip(confirmation));
    expect(text).toContain("Campus -> Airport");
    expect(text).not.toContain("→");
  });

  it("is a single page without a signature", () => {
    expect(buildConfirmationSlip(confirmation).getNumberOfPages()).toBe(1);
  });
});

describe("duty slip PDF", () => {
  it("lists the driver and the reporting details from the payload", () => {
    const text = textOf(buildDutySlip(duty));
    expect(text).toContain("Karim Mia");
    expect(text).toContain("Senior Driver");
    expect(text).toContain("SYLHET-11-2233");
    expect(text).not.toContain("Superseded");
  });

  it("marks a superseded slip under the masthead and across the page", () => {
    const text = textOf(buildDutySlip({ ...duty, status: "Superseded" }));
    expect(text).toContain("Superseded");
    expect(text).toContain("see new slip");
    expect(text).toContain("SUPERSEDED");
  });

  it("uses the same sections as the confirmation slip", () => {
    const text = textOf(buildDutySlip(duty));
    for (const heading of ["DRIVER INFORMATION", "REQUISITION DETAILS", "SIGNATURES"]) {
      expect(text).toContain(heading);
    }
    expect(buildDutySlip(duty).getNumberOfPages()).toBe(1);
  });

  it("signs with the driver only, with no Transport Administrator box", () => {
    const text = textOf(buildDutySlip(duty));
    expect(text).toContain("Driver's signature");
    expect(text).not.toContain("Issued by");
    expect(text).not.toContain("Transport Administrator");
  });
});

describe("loadPdfImage", () => {
  beforeEach(() => fetchBlob.mockReset());

  it("returns a PNG data URL for a PNG file", async () => {
    fetchBlob.mockResolvedValueOnce(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }));
    await expect(loadPdfImage("/api/v1/files/F1")).resolves.toEqual({
      dataUrl: "data:image/png;base64,AQID",
      format: "PNG",
    });
  });

  it("returns nothing for a type jsPDF cannot draw", async () => {
    fetchBlob.mockResolvedValueOnce(new Blob(["x"], { type: "image/webp" }));
    await expect(loadPdfImage("/api/v1/files/F1")).resolves.toBeUndefined();
  });

  it("returns nothing when the download fails, so the slip is still produced", async () => {
    fetchBlob.mockRejectedValueOnce(new Error("404"));
    await expect(loadPdfImage("/api/v1/files/F1")).resolves.toBeUndefined();
  });
});
