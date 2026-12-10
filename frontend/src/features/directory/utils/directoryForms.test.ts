import { describe, expect, it } from "vitest";

import type { DirectoryUnit } from "@/shared/api/directoryAdmin";

import {
  buildUnitPatch,
  describeDeleteExtras,
  describeInUse,
  isRename,
  personEditPath,
  shortCodeProblem,
} from "./directoryForms";

const unit: DirectoryUnit = {
  id: 1,
  kind: "Department",
  name: "IICT",
  shortCode: "IICT",
  school: "School of Applied Sciences",
  isActive: true,
};
const same = { name: "IICT", shortCode: "IICT", school: "School of Applied Sciences" };

describe("shortCodeProblem", () => {
  it("accepts none, or 2 to 20 letters or digits", () => {
    expect(shortCodeProblem("")).toBeNull();
    expect(shortCodeProblem(" cse ")).toBeNull();
    expect(shortCodeProblem("C")).not.toBeNull();
    expect(shortCodeProblem("C-S")).not.toBeNull();
    expect(shortCodeProblem("A".repeat(21))).not.toBeNull();
  });
});

describe("buildUnitPatch", () => {
  it("sends nothing when nothing changed", () => {
    expect(buildUnitPatch(unit, same)).toEqual({});
  });

  it("sends only what changed, with the short code in capitals", () => {
    expect(
      buildUnitPatch(unit, { ...same, name: " IICT Department ", shortCode: "iict2" }),
    ).toEqual({
      name: "IICT Department",
      shortCode: "IICT2",
    });
  });

  it("removes the short code or the school by sending null", () => {
    expect(buildUnitPatch(unit, { ...same, shortCode: " ", school: "" })).toEqual({
      shortCode: null,
      school: null,
    });
  });

  it("does not send a school for a unit that has none and still has none", () => {
    const office: DirectoryUnit = { id: 2, kind: "Office", name: "Registrar", isActive: true };
    expect(buildUnitPatch(office, { name: "Registrar", shortCode: "", school: "" })).toEqual({});
  });
});

describe("isRename", () => {
  it("is true only for a different, non-empty name", () => {
    expect(isRename(unit, "IICT")).toBe(false);
    expect(isRename(unit, " IICT ")).toBe(false);
    expect(isRename(unit, "")).toBe(false);
    expect(isRename(unit, "ICT")).toBe(true);
  });
});

describe("describeInUse", () => {
  it("names the active people and authorities that still use it", () => {
    const lines = describeInUse({
      people: {
        total: 2,
        items: [
          { id: "1", fullName: "Ada" },
          { id: "2", fullName: "Bob" },
        ],
      },
      authorities: {
        total: 1,
        items: [{ id: "a", personId: "1", personName: "Ada", type: "DepartmentHead" }],
      },
    });
    expect(lines).toEqual(["2 active people (Ada, Bob)", "1 active authority (Ada)"]);
  });

  it("shows five names and counts the rest, and leaves out what is not used", () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ id: String(i), fullName: `P${i}` }));
    expect(
      describeInUse({ people: { total: 12, items }, authorities: { total: 0, items: [] } }),
    ).toEqual(["12 active people (P0, P1, P2, P3, P4 and 7 more)"]);
  });
});

describe("deleting a department, office or designation", () => {
  it("links each person to their edit form", () => {
    expect(personEditPath("a b/1")).toBe("/admin/directory/people?edit=a%20b%2F1");
  });

  it("lists what else blocks a delete, apart from the people", () => {
    const details = {
      people: { total: 0, items: [] },
      authorities: {
        total: 1,
        items: [{ id: "x", personId: "p", personName: "Hana H", type: "DepartmentHead" }],
      },
      requisitions: { total: 3 },
    };
    expect(describeDeleteExtras(details)).toEqual([
      "1 approval authority (Hana H); see the Authorities page",
      "3 requisitions",
    ]);
    expect(
      describeDeleteExtras({ people: details.people, authorities: { total: 0, items: [] } }),
    ).toEqual([]);
  });
});
