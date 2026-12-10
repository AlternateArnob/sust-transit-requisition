import { describe, expect, it } from "vitest";

import type { DirectoryPerson } from "@/shared/api/directoryAdmin";

import {
  buildCreatePersonInput,
  buildPersonPatch,
  emailDomainFor,
  emptyPersonValues,
  fieldsFor,
  personFormProblem,
  personValues,
  unitOf,
} from "./personForm";

const teacher: DirectoryPerson = {
  id: "P1",
  email: "ada@sust.edu",
  fullName: "Ada",
  profile: "Teacher",
  department: { id: 1, name: "IICT" },
  designation: { id: 5, name: "Professor" },
  mobile: "01711111111",
  isActive: true,
  hasAccount: false,
};

describe("fieldsFor / emailDomainFor", () => {
  it("gives each profile its own fields and email domain", () => {
    expect(fieldsFor("Student")).toEqual({
      department: true,
      office: false,
      designation: false,
      registrationNumber: true,
    });
    expect(fieldsFor("Teacher")).toMatchObject({ department: true, designation: true });
    expect(fieldsFor("Officer")).toMatchObject({
      department: false,
      office: true,
      designation: true,
    });
    expect(emailDomainFor("Student")).toBe("student.sust.edu");
    expect(emailDomainFor("Officer")).toBe("sust.edu");
  });
});

describe("personFormProblem", () => {
  const base = {
    ...emptyPersonValues(),
    fullName: "Ada",
    email: "ada@sust.edu",
    departmentId: "1",
    designationId: "5",
  };

  it("accepts a complete teacher", () => {
    expect(personFormProblem(base, true)).toBeNull();
  });

  it("wants the profile's own email domain when adding, and ignores the email when editing", () => {
    expect(personFormProblem({ ...base, email: "ada@student.sust.edu" }, true)).toMatch(
      /@sust\.edu/,
    );
    expect(personFormProblem({ ...base, email: "ada@gmail.com" }, false)).toBeNull();
  });

  it("wants what the profile needs", () => {
    expect(personFormProblem({ ...base, fullName: " " }, true)).toBe("Full name is required.");
    expect(personFormProblem({ ...base, departmentId: "" }, true)).toBe("Department is required.");
    expect(personFormProblem({ ...base, designationId: "" }, true)).toBe(
      "Designation is required.",
    );
    const officer = { ...base, profile: "Officer" as const, officeId: "" };
    expect(personFormProblem(officer, true)).toBe("Office is required.");
    const student = {
      ...base,
      profile: "Student" as const,
      email: "a@student.sust.edu",
      designationId: "",
    };
    expect(personFormProblem(student, true)).toBe("Registration number is required.");
    expect(personFormProblem({ ...student, registrationNumber: "2020331001" }, true)).toBeNull();
  });
});

describe("buildCreatePersonInput", () => {
  it("sends only the fields the profile has, with the email in lower case", () => {
    const input = buildCreatePersonInput({
      email: " Ada@SUST.edu ",
      fullName: " Ada ",
      profile: "Teacher",
      departmentId: "1",
      officeId: "9", // left over from another profile: not sent
      designationId: "5",
      registrationNumber: "123", // not a teacher's field
      mobile: "",
    });
    expect(input).toEqual({
      email: "ada@sust.edu",
      fullName: "Ada",
      profile: "Teacher",
      departmentId: 1,
      designationId: 5,
    });
  });
});

describe("buildPersonPatch", () => {
  it("sends nothing when nothing changed", () => {
    expect(buildPersonPatch(teacher, personValues(teacher))).toEqual({});
  });

  it("sends only what changed, and null to clear the mobile", () => {
    const values = { ...personValues(teacher), fullName: "Ada Lovelace", mobile: " " };
    expect(buildPersonPatch(teacher, values)).toEqual({ fullName: "Ada Lovelace", mobile: null });
  });

  it("clears what no longer applies when the profile changes", () => {
    const values = { ...personValues(teacher), profile: "Officer" as const, officeId: "7" };
    expect(buildPersonPatch(teacher, values)).toEqual({
      profile: "Officer",
      departmentId: null,
      officeId: 7,
    });
  });
});

describe("unitOf", () => {
  it("shows the department, or the office of a Staff/Officer", () => {
    expect(unitOf(teacher)).toBe("IICT");
    expect(
      unitOf({ ...teacher, department: undefined, office: { id: 2, name: "Registrar" } }),
    ).toBe("Registrar");
    expect(unitOf({ ...teacher, department: undefined })).toBe("—");
  });
});
