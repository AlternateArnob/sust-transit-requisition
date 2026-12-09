import { describe, expect, it } from "vitest";
import {
  emailMatchesProfile,
  normaliseEmail,
  requiredEmailDomain,
  validatePersonInput,
  type PersonRulesInput,
} from "../../../src/domain/directoryRules.js";

describe("email domain by profile (Requirements v3 §6)", () => {
  it("names one exact domain per profile", () => {
    expect(requiredEmailDomain("Student")).toBe("student.sust.edu");
    expect(requiredEmailDomain("Teacher")).toBe("sust.edu");
    expect(requiredEmailDomain("Officer")).toBe("sust.edu");
  });

  it.each([
    ["student01@student.sust.edu", "Student", true],
    ["teacher01@sust.edu", "Teacher", true],
    ["officer01@sust.edu", "Officer", true],
    ["  Teacher01@SUST.edu  ", "Teacher", true],
    ["teacher01@student.sust.edu", "Teacher", false],
    ["officer01@student.sust.edu", "Officer", false],
    ["student01@sust.edu", "Student", false],
    ["teacher01@cse.sust.edu", "Teacher", false],
    ["student01@cse.student.sust.edu", "Student", false],
    ["person@gmail.com", "Teacher", false],
    ["person@gmail.com", "Student", false],
    ["person@notsust.edu", "Teacher", false],
    ["person@sust.edu.evil.com", "Teacher", false],
    ["@sust.edu", "Teacher", false],
    ["a@b@sust.edu", "Teacher", false],
    ["no-at-sign", "Teacher", false],
  ] as const)("%s as %s -> %s", (email, profile, expected) => {
    expect(emailMatchesProfile(email, profile)).toBe(expected);
  });

  it("normalises case and spaces", () => {
    expect(normaliseEmail("  Teacher01@SUST.edu ")).toBe("teacher01@sust.edu");
  });
});

describe("required fields by profile (Requirements v3 §17)", () => {
  const student: PersonRulesInput = {
    email: "student01@student.sust.edu",
    fullName: "Student One",
    profile: "Student",
    departmentId: 1,
    registrationNumber: "2020331001",
  };
  const teacher: PersonRulesInput = {
    email: "teacher01@sust.edu",
    fullName: "Teacher One",
    profile: "Teacher",
    departmentId: 1,
    designationId: 2,
  };
  const officer: PersonRulesInput = {
    email: "officer01@sust.edu",
    fullName: "Officer One",
    profile: "Officer",
    officeId: 3,
    designationId: 2,
  };
  const paths = (input: PersonRulesInput) => validatePersonInput(input).map((e) => e.path);

  it("names the Officer profile Staff/Officer in its messages", () => {
    const wrongDomain = validatePersonInput({ ...officer, email: "officer01@student.sust.edu" });
    expect(wrongDomain[0]?.message).toBe("A Staff/Officer email must end with @sust.edu.");
    const withDepartment = validatePersonInput({ ...officer, departmentId: 4 });
    expect(withDepartment.map((e) => e.message)).toContain(
      "A Staff/Officer belongs to an office, not a department.",
    );
  });

  it("accepts a complete record of each profile", () => {
    expect(paths(student)).toEqual([]);
    expect(paths(teacher)).toEqual([]);
    expect(paths(officer)).toEqual([]);
  });

  it("asks a student for a department and a registration number", () => {
    expect(paths({ ...student, departmentId: null, registrationNumber: " " })).toEqual([
      "departmentId",
      "registrationNumber",
    ]);
  });

  it("asks a teacher for a department and a designation, and gives a teacher no registration number", () => {
    expect(paths({ ...teacher, departmentId: null, designationId: null })).toEqual([
      "departmentId",
      "designationId",
    ]);
    expect(paths({ ...teacher, registrationNumber: "1" })).toEqual(["registrationNumber"]);
  });

  it("asks an officer for an office and a designation, and no department", () => {
    expect(paths({ ...officer, officeId: null, designationId: null })).toEqual([
      "officeId",
      "designationId",
    ]);
    expect(paths({ ...officer, departmentId: 1 })).toEqual(["departmentId"]);
  });

  it("keeps a student out of an office and without a designation", () => {
    expect(paths({ ...student, officeId: 3, designationId: 2 })).toEqual([
      "officeId",
      "designationId",
    ]);
  });

  it("requires a name and the right domain", () => {
    expect(paths({ ...teacher, fullName: " ", email: "teacher01@gmail.com" })).toEqual([
      "fullName",
      "email",
    ]);
  });
});
