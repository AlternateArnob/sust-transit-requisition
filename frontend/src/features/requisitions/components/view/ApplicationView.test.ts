import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  type ApplicationViewer,
  documentKind,
  historyEvents,
  viewOptions,
} from "@/features/requisitions/utils/applicationView";
import type { Requisition } from "@/types";

import ApplicationView from "./ApplicationView";

const requisition: Requisition = {
  id: "TRS-2026-001",
  requesterId: "u1",
  requesterName: "Dr. Rahim Uddin",
  department: "Physics",
  requesterDesignation: "Professor",
  contactNumber: "01711111111",
  requisitionType: "Personal",
  purpose: "Field visit",
  startDate: "2026-12-10",
  endDate: "2026-12-10",
  scheduleType: "Single",
  status: "Approved",
  requesterSignatureUrl: "/api/v1/files/sig-1",
  supportingDocumentName: "letter.pdf",
  supportingDocumentUrl: "/api/v1/files/doc-1",
  recommenderName: "Prof. Head",
  recommenderMessage: "Please approve",
  recommendedAt: "2026-12-02T08:00:00.000Z",
  recommenderSignatureUrl: "/api/v1/files/sig-2",
  createdAt: "2026-12-01T08:00:00.000Z",
  trips: [
    {
      id: "t1",
      date: "2026-12-10",
      startTime: "09:00",
      endTime: "12:00",
      vehicleCategory: "Microbus",
      route: "Campus to Airport",
      status: "Approved",
      allocation: {
        id: "a1",
        vehicleId: "v1",
        vehicleRegistrationNumber: "DHAKA-METRO-11",
        vehicleCategory: "Microbus",
        driverName: "Karim",
      },
    },
  ],
};

const render = (viewer: ApplicationViewer, value: Requisition = requisition) =>
  renderToStaticMarkup(createElement(ApplicationView, { requisition: value, viewer }));

describe("ApplicationView", () => {
  it("every role sees the requester's signature and the supporting document", () => {
    for (const viewer of ["applicant", "recommender", "transport"] as const) {
      const html = render(viewer);
      expect(html, viewer).toContain('data-view="signature" data-label="Requester"');
      expect(html, viewer).toContain('data-view="document" data-kind="pdf"');
      expect(html, viewer).toContain("Dr. Rahim Uddin");
      expect(html, viewer).toContain("Professor");
    }
  });

  it("the applicant sees the recommendation result and the vehicle, but no history", () => {
    const html = render("applicant");
    expect(html).toContain('data-view="recommendation"');
    expect(html).toContain("DHAKA-METRO-11");
    expect(html).not.toContain('data-view="history"');
  });

  it("a head sees neither the recommendation, nor the vehicle, nor the history", () => {
    const html = render("recommender");
    expect(html).not.toContain('data-view="recommendation"');
    expect(html).not.toContain("DHAKA-METRO-11");
    expect(html).not.toContain('data-view="history"');
  });

  it("the transport roles see the recommendation with its signature, the vehicle and the history", () => {
    const html = render("transport");
    expect(html).toContain('data-view="recommendation"');
    expect(html).toContain('data-label="Recommender"');
    expect(html).toContain("DHAKA-METRO-11");
    expect(html).toContain('data-view="history"');
  });

  it("falls back to the applicant's own signature only when the application has none", () => {
    const old: Requisition = { ...requisition };
    delete old.requesterSignatureUrl;
    expect(render("applicant", old)).toContain("No signature on file");
    const withFallback = renderToStaticMarkup(
      createElement(ApplicationView, {
        requisition: old,
        viewer: "applicant",
        fallbackSignatureUrl: "/api/v1/files/own",
      }),
    );
    expect(withFallback).not.toContain("No signature on file");
  });
});

describe("application view helpers", () => {
  it("previews a document by its file type", () => {
    expect(documentKind("scan.PNG")).toBe("image");
    expect(documentKind("letter.pdf")).toBe("pdf");
    expect(documentKind("notes.docx")).toBe("other");
    expect(documentKind(undefined)).toBe("other");
  });

  it("lists the recorded steps oldest first, with notes", () => {
    const events = historyEvents({
      ...requisition,
      sentBackAt: "2026-12-03T08:00:00.000Z",
      sentBackBy: "Transport In-Charge",
      sendBackNote: "Add the route",
      resubmittedAt: "2026-12-04T08:00:00.000Z",
    });
    expect(events.map((event) => event.key)).toEqual([
      "submitted",
      "recommended",
      "sent-back",
      "resubmitted",
    ]);
    expect(events[2]).toMatchObject({ note: "Add the route" });
  });

  it("gives the head the least, the transport roles the most", () => {
    expect(viewOptions("recommender")).toEqual({
      showRecommendation: false,
      showAllocation: false,
      showHistory: false,
    });
    expect(viewOptions("transport").showHistory).toBe(true);
  });
});
