import { describe, expect, it } from "vitest";

import type { Requisition } from "@/types";

import { canGenerateSlips } from "./dutySlipUtils";

const withStatus = (status: Requisition["status"]) => ({ status }) as Requisition;

describe("canGenerateSlips", () => {
  it.each(["Approved", "Partially Approved", "Completed", "Ready for Accounts"] as const)(
    "is true for %s",
    (status) => expect(canGenerateSlips(withStatus(status))).toBe(true),
  );

  it.each(["Draft", "Pending Administrator", "Information Requested", "Rejected"] as const)(
    "is false for %s",
    (status) => expect(canGenerateSlips(withStatus(status))).toBe(false),
  );
});
