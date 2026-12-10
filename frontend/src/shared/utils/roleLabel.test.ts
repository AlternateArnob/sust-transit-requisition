import { describe, expect, it } from "vitest";

import { roleLabel } from "./roleLabel";

describe("roleLabel", () => {
  it("names both scopes for a Department Head", () => {
    expect(roleLabel("DepartmentHead")).toBe("Department Head / Office Head");
  });

  it("leaves the other roles as they were", () => {
    expect(roleLabel("Applicant")).toBe("Applicant");
    expect(roleLabel("TransportInCharge")).toBe("TransportInCharge");
    expect(roleLabel("TransportAdministrator")).toBe("TransportAdministrator");
    expect(roleLabel("SuperAdmin")).toBe("SuperAdmin");
  });
});
