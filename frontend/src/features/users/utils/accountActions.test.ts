import { describe, expect, it } from "vitest";

import { deleteNotice, describeAuthorities, emailMatches } from "./accountActions";

describe("describeAuthorities", () => {
  it("names each unit with the kind of authority", () => {
    expect(
      describeAuthorities([
        { id: "1", type: "DepartmentHead", unit: { id: 1, name: "IICT" } },
        { id: "2", type: "OfficeHead", unit: { id: 2, name: "Registrar Office" } },
      ]),
    ).toBe("IICT (Department Head), Registrar Office (Office Head)");
  });
});

describe("emailMatches", () => {
  it("ignores letter case and surrounding spaces, nothing else", () => {
    expect(emailMatches("  A@Sust.edu ", "a@sust.edu")).toBe(true);
    expect(emailMatches("a@sust.edu.bd", "a@sust.edu")).toBe(false);
    expect(emailMatches("", "a@sust.edu")).toBe(false);
  });
});

describe("deleteNotice", () => {
  it("says that records are kept when the account was erased and not removed", () => {
    expect(deleteNotice("deleted", "Ada")).toBe("Ada's account was deleted.");
    expect(deleteNotice("erased", "Ada")).toContain("Deleted user");
  });
});
