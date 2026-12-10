import { describe, expect, it } from "vitest";

import type { AppNotification } from "@/types";

import { notificationTarget } from "./notificationUtils";

const requisition = (type: AppNotification["type"]): AppNotification => ({
  id: "n1",
  type,
  message: "m",
  timestamp: "2026-11-30T00:00:00.000Z",
  linkType: "requisition",
  linkId: "r1",
});

describe("notificationTarget", () => {
  it("sends a Department Head's recommendation pings to the recommender and the rest to My Requisitions", () => {
    expect(notificationTarget(requisition("New Requisition"), "DepartmentHead")).toBe(
      "/admin/recommender/r1",
    );
    expect(notificationTarget(requisition("Trip Approved"), "DepartmentHead")).toBe(
      "/my-requisitions?open=r1",
    );
  });

  it("keeps an Applicant out of /admin and opens nothing for a link-less ping of staff", () => {
    expect(notificationTarget(requisition("Trip Approved"), "Applicant")).toBe(
      "/my-requisitions?open=r1",
    );
    const plain: AppNotification = { ...requisition("Configuration"), linkType: undefined };
    expect(notificationTarget(plain, "Applicant")).toBe("/dashboard");
    expect(notificationTarget(plain, "SuperAdmin")).toBeNull();
  });
});
