import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiRequest } from "./client";
import { type RequisitionInput, saveApplication } from "./requisitions";

vi.mock("./client", () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);

const input: RequisitionInput = {
  requisitionType: "Personal",
  purpose: "Field visit",
  declarationConfirmed: true,
  trips: [
    {
      date: "2026-12-10",
      startTime: "09:00",
      endTime: "11:00",
      vehicleCategory: "Any",
      destination: "Zindabazar",
    },
  ],
};
const file = new File(["x"], "letter.pdf", { type: "application/pdf" });

/** `method path` of every call, in order. */
const calls = () =>
  request.mock.calls.map(([path, options]) => `${options?.method ?? "GET"} ${path}`);

beforeEach(() => {
  request.mockReset();
  request.mockImplementation(async () => ({ id: "TRS-2026-007", status: "Draft" }));
});

describe("saveApplication", () => {
  it("submits a new application in one call when there is no document", async () => {
    await saveApplication({ mode: "submit", input });
    expect(calls()).toEqual(["POST /requisitions"]);
    expect(request.mock.calls[0]![1]!.body).toMatchObject({ mode: "submit" });
  });

  it("attaches the document between saving the draft and submitting it", async () => {
    const onDraftSaved = vi.fn();
    await saveApplication({ mode: "submit", input, file, onDraftSaved });
    expect(calls()).toEqual([
      "POST /requisitions",
      "POST /requisitions/TRS-2026-007/supporting-document",
      "POST /requisitions/TRS-2026-007/submit",
    ]);
    expect(request.mock.calls[0]![1]!.body).toMatchObject({ mode: "draft" });
    expect(request.mock.calls[2]![1]!.body).toEqual({ declarationConfirmed: true });
    expect(onDraftSaved).toHaveBeenCalledWith("TRS-2026-007");
  });

  it("keeps the draft when the submit is refused, so a retry edits it", async () => {
    const onDraftSaved = vi.fn();
    request
      .mockResolvedValueOnce({ id: "TRS-2026-007", status: "Draft" }) // create the draft
      .mockResolvedValueOnce({ id: "TRS-2026-007", status: "Draft" }) // attach the document
      .mockRejectedValueOnce(new Error("422")); // the submit
    await expect(saveApplication({ mode: "submit", input, file, onDraftSaved })).rejects.toThrow(
      "422",
    );
    expect(onDraftSaved).toHaveBeenCalledWith("TRS-2026-007");

    request.mockClear();
    await saveApplication({
      mode: "submit",
      input,
      existing: { id: "TRS-2026-007", status: "Draft" },
    });
    expect(calls()).toEqual([
      "PUT /requisitions/TRS-2026-007",
      "POST /requisitions/TRS-2026-007/submit",
    ]);
  });

  it("uploads a new document before resubmitting a returned requisition", async () => {
    await saveApplication({
      mode: "submit",
      input,
      file,
      existing: { id: "TRS-2026-003", status: "Information Requested" },
    });
    expect(calls()).toEqual([
      "POST /requisitions/TRS-2026-003/supporting-document",
      "PUT /requisitions/TRS-2026-003/resubmit",
    ]);
  });

  it("saves a draft without submitting it", async () => {
    await saveApplication({ mode: "draft", input });
    expect(calls()).toEqual(["POST /requisitions"]);
    expect(request.mock.calls[0]![1]!.body).toMatchObject({ mode: "draft" });
  });
});
