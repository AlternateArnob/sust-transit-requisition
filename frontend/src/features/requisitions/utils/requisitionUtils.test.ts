import { describe, expect, it } from "vitest";
import type { Requisition, Trip } from "@/types";
import {
  isInActiveQueue,
  isInTransportAdministratorQueue,
  isInTransportInChargeQueue,
} from "./requisitionUtils";

const requisition = (status: Requisition["status"], tripStatuses: Trip["status"][]) =>
  ({ status, trips: tripStatuses.map((tripStatus) => ({ status: tripStatus })) }) as Requisition;

describe("isInTransportAdministratorQueue", () => {
  it("holds a requisition forwarded to the Administrator", () => {
    expect(isInTransportAdministratorQueue(requisition("Pending Administrator", ["Pending"]))).toBe(
      true,
    );
  });

  it("keeps a partly decided requisition only while a trip is still Pending", () => {
    expect(
      isInTransportAdministratorQueue(requisition("Partially Approved", ["Approved", "Pending"])),
    ).toBe(true);
    expect(
      isInTransportAdministratorQueue(requisition("Partially Approved", ["Approved", "Rejected"])),
    ).toBe(false);
  });

  it("never holds an Approved or Recommended requisition", () => {
    expect(isInTransportAdministratorQueue(requisition("Approved", ["Approved"]))).toBe(false);
    expect(isInTransportAdministratorQueue(requisition("Recommended", ["Pending"]))).toBe(false);
  });
});

describe("queues", () => {
  it("the In-Charge holds Recommended and Pending on Transport Office", () => {
    expect(isInTransportInChargeQueue(requisition("Recommended", ["Pending"]))).toBe(true);
    expect(
      isInTransportInChargeQueue(requisition("Pending on Transport Office", ["Pending"])),
    ).toBe(true);
    expect(isInTransportInChargeQueue(requisition("Pending Administrator", ["Pending"]))).toBe(
      false,
    );
  });

  it("the active queue is both, and a finished mixed requisition is in neither", () => {
    expect(isInActiveQueue(requisition("Recommended", ["Pending"]))).toBe(true);
    expect(isInActiveQueue(requisition("Partially Approved", ["Approved", "Rejected"]))).toBe(
      false,
    );
  });
});
