import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ApiError } from "@/shared/api/client";
import { guardConflict } from "@/shared/api/guardConflict";

import GuardConflictNotice from "./GuardConflictNotice";

// One test per guard of Part 1 §11.9, from the 409 body the backend really sends: what the person
// reads on screen must contain the server's sentence and the reason or the trips behind it.

const clash = (id: string, requisitionId: string, date: string, start: string, end: string) => ({
  allocationId: id,
  requisitionId,
  tripId: `trip-${id}`,
  date,
  startTime: start,
  endTime: end,
});

function render(code: string, message: string, details: unknown): string {
  const conflict = guardConflict(new ApiError({ status: 409, code, message, details }));
  if (!conflict) throw new Error("not recognised as a guard conflict");
  return renderToStaticMarkup(createElement(GuardConflictNotice, { conflict }));
}

describe("GuardConflictNotice - eligibility when assigning or approving", () => {
  const generic = "This vehicle cannot be assigned to this trip.";
  const blockers: [string, string][] = [
    ["not Active or not available for requisition", "Vehicle is Under Maintenance"],
    ["on an off-day on the trip date", "Vehicle marked off-day on this date"],
    [
      "busy with student transport when the trip starts",
      "Used for student transport on 2031-03-04 until 9:30 AM — not free yet",
    ],
    [
      "double-booked at an overlapping time",
      "Already allocated to another trip at an overlapping time",
    ],
  ];

  it.each(blockers)(
    "shows why a vehicle %s, which the generic sentence does not say",
    (_, blocker) => {
      const html = render("VEHICLE_NOT_ELIGIBLE", generic, { blockers: [blocker], warnings: [] });
      expect(html).toContain(generic);
      expect(html).toContain(`✕ ${blocker}`);
      expect(html).not.toContain("Trips to reassign first");
    },
  );

  it("shows the blockers when approval finds the vehicle no longer eligible", () => {
    const html = render(
      "VEHICLE_NOT_ELIGIBLE",
      "The assigned vehicle can no longer take this trip.",
      {
        blockers: ["Vehicle is Under Maintenance"],
        warnings: [],
      },
    );
    expect(html).toContain("The assigned vehicle can no longer take this trip.");
    expect(html).toContain("✕ Vehicle is Under Maintenance");
  });

  it("lists every blocker", () => {
    const html = render("VEHICLE_NOT_ELIGIBLE", generic, {
      blockers: ["Vehicle is Under Maintenance", "Vehicle marked off-day on this date"],
    });
    expect(html).toContain("✕ Vehicle is Under Maintenance");
    expect(html).toContain("✕ Vehicle marked off-day on this date");
  });
});

describe("GuardConflictNotice - changes that would strand an allocated trip", () => {
  const allocations = [
    clash("b", "TRS-2026-002", "2031-03-06", "14:00", "16:00"),
    clash("a", "TRS-2026-001", "2031-03-04", "09:00", "11:00"),
  ];
  const guards: [string, string][] = [
    [
      "VEHICLE_HAS_UPCOMING_ALLOCATIONS",
      "This vehicle has upcoming allocations (2031-03-04 09:00–11:00, 2031-03-06 14:00–16:00). Reassign those trips first.",
    ],
    [
      "OFFDAY_CLASHES_WITH_ALLOCATIONS",
      "This off-day clashes with upcoming allocations (2031-03-04 09:00–11:00, 2031-03-06 14:00–16:00). Reassign those trips first.",
    ],
    [
      "SCHEDULE_CLASHES_WITH_ALLOCATIONS",
      "This schedule clashes with upcoming allocations (2031-03-04 09:00–11:00, 2031-03-06 14:00–16:00). Reassign those trips first.",
    ],
  ];

  it.each(guards)(
    "%s shows the server's sentence and the trips, earliest first",
    (code, message) => {
      const html = render(code, message, { allocations });
      expect(html).toContain(message);
      expect(html).toContain("Trips to reassign first");
      expect(html).toContain("TRS-2026-001 · 2031-03-04 · 09:00–11:00");
      expect(html).toContain("TRS-2026-002 · 2031-03-06 · 14:00–16:00");
      expect(html.indexOf("TRS-2026-001")).toBeLessThan(html.indexOf("TRS-2026-002"));
      expect(html).not.toContain("✕");
    },
  );
});

describe("GuardConflictNotice - robustness", () => {
  it("is an alert and shows the sentence alone when the server sent no details", () => {
    const html = render(
      "VEHICLE_HAS_UPCOMING_ALLOCATIONS",
      "Reassign those trips first.",
      undefined,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Reassign those trips first.");
    expect(html).not.toContain("<ul");
  });

  it("escapes what the server sends", () => {
    const html = render("VEHICLE_NOT_ELIGIBLE", "<b>x</b>", {
      blockers: ["<img src=x onerror=1>"],
    });
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<img");
  });
});
