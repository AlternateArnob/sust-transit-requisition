import { describe, expect, it } from "vitest";

import { profileLabel } from "./profileLabel";

describe("profileLabel", () => {
  it("shows Officer as Staff/Officer and leaves the other types as they are", () => {
    expect(profileLabel("Officer")).toBe("Staff/Officer");
    expect(profileLabel("Student")).toBe("Student");
    expect(profileLabel("Teacher")).toBe("Teacher");
  });
});
