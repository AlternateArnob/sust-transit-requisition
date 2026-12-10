import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiRequest } from "./client";
import { generateDutySlip, getConfirmationSlip, getDutySlipData, listDutySlips } from "./slips";

vi.mock("./client", () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);

beforeEach(() => request.mockReset());

describe("slips API", () => {
  it("reads the confirmation slip with a plain GET", async () => {
    await getConfirmationSlip("TRS-2026-001");
    expect(request.mock.calls[0]).toEqual(["/requisitions/TRS-2026-001/confirmation-slip"]);
  });

  it("unwraps the per-driver list", async () => {
    request.mockResolvedValueOnce({ data: [{ driverId: "D1", slips: [] }] });
    await expect(listDutySlips("TRS-2026-001")).resolves.toEqual([{ driverId: "D1", slips: [] }]);
    expect(request.mock.calls[0]![0]).toBe("/requisitions/TRS-2026-001/duty-slips");
  });

  it("generates a duty slip by driver only", async () => {
    await generateDutySlip("TRS-2026-001", "D1");
    expect(request.mock.calls[0]).toEqual([
      "/requisitions/TRS-2026-001/duty-slips",
      { method: "POST", body: { driverId: "D1" } },
    ]);
  });

  it("downloads a driver slip from the data endpoint, which records nothing", async () => {
    await getDutySlipData("TRS-2026-001", "D1");
    expect(request.mock.calls[0]).toEqual(["/requisitions/TRS-2026-001/duty-slips/D1/data"]);
  });
});
