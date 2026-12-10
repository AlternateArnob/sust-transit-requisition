import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  forwardToAdministrator,
  listAdminRequisitions,
  sendBackToApplicant,
  sendBackToInCharge,
} from "./adminRequisitions";
import { apiRequest } from "./client";
import { assignVehicle, listVehicleOptions, rejectTrip } from "./trips";

vi.mock("./client", () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);

beforeEach(() => request.mockReset());

describe("trips API", () => {
  it("assigns by vehicle only; the server picks the permanent driver", async () => {
    await assignVehicle("T1", "V1");
    expect(request.mock.calls[0]).toEqual([
      "/trips/T1/allocation",
      { method: "PUT", body: { vehicleId: "V1" } },
    ]);
  });

  it("reads every vehicle option from the list wrapper", async () => {
    request.mockResolvedValueOnce({ data: [{ eligible: false, blockers: ["x"], warnings: [] }] });
    await expect(listVehicleOptions("T1")).resolves.toHaveLength(1);
    expect(request.mock.calls[0]![0]).toBe("/trips/T1/vehicle-options");
  });

  it("rejects a trip with the reason and remarks only when there are some", async () => {
    await rejectTrip("T1", "Other", "  ");
    await rejectTrip("T1", "Other", " Road closed ");
    expect(request.mock.calls[0]![1]!.body).toEqual({ reason: "Other" });
    expect(request.mock.calls[1]![1]!.body).toEqual({ reason: "Other", remarks: "Road closed" });
  });
});

describe("admin requisitions API", () => {
  it("asks for one tab and page; an unset type is not sent", async () => {
    await listAdminRequisitions({ tab: "queue", page: 2, pageSize: 20 });
    expect(request.mock.calls[0]).toEqual([
      "/admin/requisitions",
      { query: { tab: "queue", type: undefined, page: 2, pageSize: 20 } },
    ]);
  });

  it("forwards with a bare POST", async () => {
    await forwardToAdministrator("TRS-2026-001");
    expect(request.mock.calls[0]).toEqual([
      "/requisitions/TRS-2026-001/forward",
      { method: "POST" },
    ]);
  });

  it("sends back to the applicant with an optional note", async () => {
    await sendBackToApplicant("TRS-2026-001", "  ");
    await sendBackToApplicant("TRS-2026-001", " Add the route ");
    expect(request.mock.calls[0]![1]!.body).toEqual({});
    expect(request.mock.calls[1]![1]!.body).toEqual({ note: "Add the route" });
  });

  it("sends back to the In-Charge with trimmed remarks", async () => {
    await sendBackToInCharge("TRS-2026-001", " Wrong vehicle ");
    expect(request.mock.calls[0]).toEqual([
      "/requisitions/TRS-2026-001/send-back-to-in-charge",
      { method: "POST", body: { remarks: "Wrong vehicle" } },
    ]);
  });
});
