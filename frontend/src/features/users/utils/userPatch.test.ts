import { describe, expect, it } from "vitest";

import type { ApiUser } from "@/shared/api/types";

import { buildUserPatch } from "./userPatch";

const user = (overrides: Partial<ApiUser> = {}): ApiUser => ({
  id: "U1",
  email: "a@sust.edu",
  role: "Applicant",
  fullName: "Ada",
  mobile: "01711111111",
  hasSignature: false,
  isVerified: true,
  isActive: true,
  createdAt: "2026-01-01T00:00:00Z",
  ...overrides,
});

const same = { fullName: "Ada", email: "a@sust.edu", mobile: "01711111111" } as const;

describe("buildUserPatch", () => {
  it("sends nothing when nothing changed", () => {
    expect(buildUserPatch(user(), { ...same, role: "Applicant" })).toEqual({});
  });

  it("sends only the fields that changed, with the email in lower case", () => {
    const patch = buildUserPatch(user(), {
      ...same,
      email: " New@SUST.edu ",
      role: "TransportInCharge",
    });
    expect(patch).toEqual({ email: "new@sust.edu", role: "TransportInCharge" });
  });

  it("clears the mobile with an empty string", () => {
    expect(buildUserPatch(user(), { ...same, mobile: " ", role: "Applicant" })).toEqual({
      mobile: "",
    });
  });

  it("never sends the name of an account whose identity comes from the university records", () => {
    const linked = user({ identityFromDirectory: true });
    expect(
      buildUserPatch(linked, { ...same, fullName: "Someone Else", role: "Applicant" }),
    ).toEqual({});
  });

  it("never sends the Department Head role", () => {
    const head = user({ role: "DepartmentHead" });
    expect(buildUserPatch(head, { ...same, role: "DepartmentHead" })).toEqual({});
  });
});
