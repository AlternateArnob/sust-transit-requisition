import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiRequest, clearAccessToken, setAccessToken } from "./client";
import { GUARD_CONFLICT_CODES, guardConflict } from "./guardConflict";

// The `error` objects below are the bodies the backend really sent for each Part 1 §11.9 guard
// (recorded from the running API, ids shortened).

const clash = {
  allocationId: "f5a7ae1c-048e-4de6-bed9-879e7ba83cd0",
  requisitionId: "TRS-2026-001",
  tripId: "b8750f14-5b77-4588-a2e5-ce7a2a93f797",
  date: "2031-03-04",
  startTime: "09:00",
  endTime: "11:00",
};

const conflict = (code: string, message: string, details?: unknown, status = 409) =>
  new ApiError({ status, code, message, details });

describe("guardConflict", () => {
  it("reads the clashing trips of the three fleet guards", () => {
    const cases: [string, string][] = [
      [
        "VEHICLE_HAS_UPCOMING_ALLOCATIONS",
        "This vehicle has upcoming allocations (2031-03-04 09:00–11:00). Reassign those trips first.",
      ],
      [
        "OFFDAY_CLASHES_WITH_ALLOCATIONS",
        "This off-day clashes with upcoming allocations (2031-03-04 09:00–11:00). Reassign those trips first.",
      ],
      [
        "SCHEDULE_CLASHES_WITH_ALLOCATIONS",
        "This schedule clashes with upcoming allocations (2031-03-04 09:00–11:00). Reassign those trips first.",
      ],
    ];
    for (const [code, message] of cases) {
      expect(guardConflict(conflict(code, message, { allocations: [clash] }))).toEqual({
        code,
        message,
        blockers: [],
        allocations: [clash],
      });
    }
  });

  it("reads the blockers of an assign or approve refusal, whose message is generic", () => {
    const real: [string, string, string][] = [
      ["assign", "This vehicle cannot be assigned to this trip.", "Vehicle is Under Maintenance"],
      [
        "assign",
        "This vehicle cannot be assigned to this trip.",
        "Vehicle marked off-day on this date",
      ],
      [
        "assign",
        "This vehicle cannot be assigned to this trip.",
        "Used for student transport on 2031-03-04 until 9:30 AM — not free yet",
      ],
      [
        "assign",
        "This vehicle cannot be assigned to this trip.",
        "Already allocated to another trip at an overlapping time",
      ],
      [
        "approve",
        "The assigned vehicle can no longer take this trip.",
        "Vehicle is Under Maintenance",
      ],
    ];
    for (const [, message, blocker] of real) {
      expect(
        guardConflict(
          conflict("VEHICLE_NOT_ELIGIBLE", message, { blockers: [blocker], warnings: [] }),
        ),
      ).toEqual({ code: "VEHICLE_NOT_ELIGIBLE", message, blockers: [blocker], allocations: [] });
    }
  });

  it("keeps every blocker, in the server's order", () => {
    const result = guardConflict(
      conflict("VEHICLE_NOT_ELIGIBLE", "x", { blockers: ["first", "second"], warnings: ["w"] }),
    );
    expect(result?.blockers).toEqual(["first", "second"]);
  });

  it("lists the clashing trips earliest first", () => {
    const later = { ...clash, allocationId: "b", date: "2031-03-06" };
    const sameDayLater = { ...clash, allocationId: "c", startTime: "14:00", endTime: "16:00" };
    const result = guardConflict(
      conflict("OFFDAY_CLASHES_WITH_ALLOCATIONS", "x", {
        allocations: [later, sameDayLater, clash],
      }),
    );
    expect(result?.allocations.map((item) => item.allocationId)).toEqual([
      clash.allocationId,
      "c",
      "b",
    ]);
  });

  it("still returns the message when the details are missing or the wrong shape", () => {
    for (const details of [undefined, null, "text", 42, [], { allocations: "no", blockers: 7 }]) {
      expect(
        guardConflict(conflict("VEHICLE_HAS_UPCOMING_ALLOCATIONS", "Reassign first.", details)),
      ).toEqual({
        code: "VEHICLE_HAS_UPCOMING_ALLOCATIONS",
        message: "Reassign first.",
        blockers: [],
        allocations: [],
      });
    }
  });

  it("skips malformed entries without dropping the good ones", () => {
    const result = guardConflict(
      conflict("SCHEDULE_CLASHES_WITH_ALLOCATIONS", "x", {
        allocations: [null, "x", { ...clash, tripId: 5 }, { requisitionId: "TRS-2026-002" }, clash],
        blockers: ["", 3, "kept"],
      }),
    );
    expect(result?.allocations).toEqual([clash]);
    expect(result?.blockers).toEqual(["kept"]);
  });

  it("is null for every other error, so callers keep using errorMessage", () => {
    expect(
      guardConflict(conflict("VEHICLE_HAS_HISTORY", "x", { allocations: [clash] })),
    ).toBeNull();
    expect(guardConflict(conflict("DRIVER_ALREADY_ASSIGNED", "x"))).toBeNull();
    expect(guardConflict(conflict("VALIDATION_ERROR", "x", [], 422))).toBeNull();
    // A guard code is only a guard on a 409.
    expect(guardConflict(conflict("VEHICLE_NOT_ELIGIBLE", "x", {}, 500))).toBeNull();
    expect(guardConflict(new Error("boom"))).toBeNull();
    expect(guardConflict("VEHICLE_NOT_ELIGIBLE")).toBeNull();
    expect(guardConflict(null)).toBeNull();
    expect(guardConflict(undefined)).toBeNull();
  });

  it("knows exactly the four guard codes of the backend", () => {
    expect([...GUARD_CONFLICT_CODES].sort()).toEqual([
      "OFFDAY_CLASHES_WITH_ALLOCATIONS",
      "SCHEDULE_CLASHES_WITH_ALLOCATIONS",
      "VEHICLE_HAS_UPCOMING_ALLOCATIONS",
      "VEHICLE_NOT_ELIGIBLE",
    ]);
  });
});

describe("through apiRequest, as the app receives it", () => {
  // The full body the server sends: `{ error: { code, message, details, requestId } }`.
  const respond = (status: number, error: object) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error }), { status }))),
    );

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAccessToken();
  });

  it("keeps the blockers of a refused assignment", async () => {
    setAccessToken("t");
    respond(409, {
      code: "VEHICLE_NOT_ELIGIBLE",
      message: "This vehicle cannot be assigned to this trip.",
      details: { blockers: ["Vehicle is Under Maintenance"], warnings: [] },
      requestId: "req-1",
    });
    const error = await apiRequest("/trips/t1/allocation", { method: "PUT" }).catch((e) => e);
    expect(guardConflict(error)).toEqual({
      code: "VEHICLE_NOT_ELIGIBLE",
      message: "This vehicle cannot be assigned to this trip.",
      blockers: ["Vehicle is Under Maintenance"],
      allocations: [],
    });
  });

  it("keeps the clashing trips of a refused off-day", async () => {
    setAccessToken("t");
    respond(409, {
      code: "OFFDAY_CLASHES_WITH_ALLOCATIONS",
      message: "This off-day clashes with upcoming allocations (2031-03-04 09:00–11:00).",
      details: { allocations: [clash] },
      requestId: "req-2",
    });
    const error = await apiRequest("/off-days", { method: "POST" }).catch((e) => e);
    expect(guardConflict(error)?.allocations).toEqual([clash]);
  });

  it("is null for a 409 that is not a guard", async () => {
    setAccessToken("t");
    respond(409, { code: "VEHICLE_HAS_HISTORY", message: "Mark it Out-of-Service instead." });
    const error = await apiRequest("/vehicles/v1", { method: "DELETE" }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(guardConflict(error)).toBeNull();
  });
});
