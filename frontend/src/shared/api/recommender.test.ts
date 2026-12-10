import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiRequest } from "./client";
import { inboxCount, recommend, rejectRequisition, sendBackToApplicant } from "./recommender";

vi.mock("./client", () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);

beforeEach(() => request.mockReset());

describe("recommender API", () => {
  it("recommends with the message only when there is one", async () => {
    await recommend("TRS-2026-001", "  ");
    await recommend("TRS-2026-001", " Needed for the field trip ");
    expect(request.mock.calls[0]).toEqual([
      "/requisitions/TRS-2026-001/recommend",
      { method: "POST", body: {} },
    ]);
    expect(request.mock.calls[1]![1]!.body).toEqual({ message: "Needed for the field trip" });
  });

  it("rejects with a reason and trimmed remarks", async () => {
    await rejectRequisition("TRS-2026-001", "Schedule conflict", " Clashes with exams ");
    expect(request.mock.calls[0]).toEqual([
      "/requisitions/TRS-2026-001/reject",
      { method: "POST", body: { reason: "Schedule conflict", remarks: "Clashes with exams" } },
    ]);
  });

  it("sends back with `remarks` and no reason", async () => {
    await sendBackToApplicant("TRS-2026-001", " Add the route ");
    expect(request.mock.calls[0]).toEqual([
      "/requisitions/TRS-2026-001/send-back-to-applicant",
      { method: "POST", body: { remarks: "Add the route" } },
    ]);
  });

  it("reads the badge number from the count endpoint", async () => {
    request.mockResolvedValueOnce({ count: 3 });
    await expect(inboxCount()).resolves.toBe(3);
  });
});
