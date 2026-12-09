import { describe, expect, it } from "vitest";
import {
  DEPARTMENT_SEEDS,
  DESIGNATION_SEEDS,
  OFFICE_SEEDS,
  OFFICE_SHORT_CODES,
} from "../../seeds/data/directory.js";

describe("directory seed data", () => {
  it("has 28 departments and 16 offices (Part 1 §16.1 and Requirements v3 §4)", () => {
    expect(DEPARTMENT_SEEDS).toHaveLength(28);
    expect(OFFICE_SEEDS).toHaveLength(16);
  });

  it("has unique names within each kind (a department and an office may share one)", () => {
    const departments = DEPARTMENT_SEEDS.map((unit) => unit.name.toLowerCase());
    expect(new Set(departments).size).toBe(departments.length);
    const offices = OFFICE_SEEDS.map((name) => name.toLowerCase());
    expect(new Set(offices).size).toBe(offices.length);
  });

  it("gives every department a school and has no stray whitespace in any name", () => {
    for (const unit of DEPARTMENT_SEEDS) {
      expect(unit.school.length).toBeGreaterThan(0);
      expect(unit.name).toBe(unit.name.trim());
    }
    for (const office of OFFICE_SEEDS) expect(office).toBe(office.trim());
  });

  it("makes IICT both an office and a department with the same name and code, and has no Software Engineering", () => {
    const iict = "Institute of Information and Communication Technology";
    expect(OFFICE_SEEDS).toContain(iict);
    expect(OFFICE_SHORT_CODES[iict]).toBe("IICT");
    expect(DEPARTMENT_SEEDS.find((unit) => unit.name === iict)?.shortCode).toBe("IICT");
    expect(DEPARTMENT_SEEDS.some((unit) => unit.name === "Software Engineering")).toBe(false);
    expect(OFFICE_SEEDS).not.toContain("Software Engineering");
    expect(
      DEPARTMENT_SEEDS.find((unit) => unit.name === "Computer Science and Engineering")?.shortCode,
    ).toBe("CSE");
  });

  it("has unique short codes within each kind and unique designations", () => {
    const departmentCodes = DEPARTMENT_SEEDS.flatMap((unit) =>
      unit.shortCode ? [unit.shortCode] : [],
    );
    const officeCodes = Object.values(OFFICE_SHORT_CODES);
    expect(new Set(departmentCodes).size).toBe(departmentCodes.length);
    expect(new Set(officeCodes).size).toBe(officeCodes.length);
    expect(new Set(DESIGNATION_SEEDS).size).toBe(DESIGNATION_SEEDS.length);
  });
});
