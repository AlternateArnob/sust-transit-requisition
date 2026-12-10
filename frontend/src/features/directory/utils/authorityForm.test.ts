import { describe, expect, it } from "vitest";

import type { DirectoryPerson } from "@/shared/api/directoryAdmin";

import { authorityLabel, authorityTypeOf, isOutsideOwnUnit, ownUnitId } from "./authorityForm";

const person = (overrides: Partial<DirectoryPerson>): DirectoryPerson => ({
  id: "p1",
  email: "a@sust.edu",
  fullName: "A",
  profile: "Teacher",
  isActive: true,
  hasAccount: true,
  ...overrides,
});

describe("authorityForm", () => {
  it("gives a Department Head for a department and an Office Head for an office", () => {
    expect(authorityTypeOf("Department")).toBe("DepartmentHead");
    expect(authorityTypeOf("Office")).toBe("OfficeHead");
    expect(authorityLabel("OfficeHead")).toBe("Office Head");
  });

  it("finds the unit a person is filed under", () => {
    expect(ownUnitId(person({ department: { id: 3, name: "CSE" } }))).toBe(3);
    expect(ownUnitId(person({ profile: "Officer", office: { id: 9, name: "Registrar" } }))).toBe(9);
    expect(ownUnitId(person({}))).toBeUndefined();
  });

  it("warns only when the unit is not the person's own", () => {
    const teacher = person({ department: { id: 3, name: "CSE" } });
    expect(isOutsideOwnUnit(teacher, 3)).toBe(false);
    expect(isOutsideOwnUnit(teacher, 4)).toBe(true);
  });
});
