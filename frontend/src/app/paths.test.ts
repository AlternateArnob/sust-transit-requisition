import { describe, expect, it } from "vitest";

import { homePathFor, isAdminRole, isApplicantSide } from "@/shared/utils/permissions";

import { childPath, PATHS, pathTo } from "./paths";

describe("paths", () => {
  it("turns an /admin page into its nested route path", () => {
    expect(childPath(PATHS.users)).toBe("users");
    expect(childPath(PATHS.people)).toBe("directory/people");
    expect(childPath("/elsewhere")).toBe("/elsewhere");
  });

  it("encodes ids in page links", () => {
    expect(pathTo.openMyRequisition("SUST/26 1")).toBe("/my-requisitions?open=SUST%2F26%201");
    expect(pathTo.recommenderRequisition("12")).toBe("/admin/recommender/12");
  });
});

describe("permissions", () => {
  it("sends staff and heads to /admin, applicants to /dashboard", () => {
    expect(homePathFor("SuperAdmin")).toBe("/admin");
    expect(homePathFor("TransportInCharge")).toBe("/admin");
    expect(homePathFor("DepartmentHead")).toBe("/admin");
    expect(homePathFor("Applicant")).toBe("/dashboard");
  });

  it("tells staff and applicant-side roles apart", () => {
    expect(isAdminRole("TransportAdministrator")).toBe(true);
    expect(isAdminRole("DepartmentHead")).toBe(false);
    expect(isApplicantSide("DepartmentHead")).toBe(true);
    expect(isApplicantSide("SuperAdmin")).toBe(false);
  });
});
