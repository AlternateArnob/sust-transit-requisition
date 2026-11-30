import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "./client";
import { completeTrip, listMyMileage, recordMileage } from "./mileage";

vi.mock("./client", () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);

beforeEach(() => request.mockReset());

describe("mileage API", () => {
  it("completes a trip with a bare POST", async () => {
    await completeTrip("T1");
    expect(request.mock.calls[0]).toEqual(["/trips/T1/complete", { method: "POST" }]);
  });

  it("records the distance as a number", async () => {
    await recordMileage("T1", 42.5);
    expect(request.mock.calls[0]).toEqual([
      "/trips/T1/mileage",
      { method: "POST", body: { distanceKm: 42.5 } },
    ]);
  });

  it("unwraps my mileage list", async () => {
    request.mockResolvedValueOnce({ data: [{ requisitionId: "TRS-2026-001", entries: [] }] });
    await expect(listMyMileage()).resolves.toHaveLength(1);
    expect(request.mock.calls[0]![0]).toBe("/mileage/mine");
  });
});
