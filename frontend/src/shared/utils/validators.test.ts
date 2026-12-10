import { describe, expect, it } from "vitest";

import { isPositiveNumber, isWithinHoldWindow } from "./validators";

describe("validators", () => {
  it("isPositiveNumber accepts only numbers above zero", () => {
    expect(isPositiveNumber("5")).toBe(true);
    expect(isPositiveNumber("0")).toBe(false);
    expect(isPositiveNumber("")).toBe(false);
    expect(isPositiveNumber("abc")).toBe(false);
  });

  it("isWithinHoldWindow limits a trip to the maximum hours", () => {
    expect(isWithinHoldWindow("09:00", "12:00")).toBe(true);
    expect(isWithinHoldWindow("09:00", "12:01")).toBe(false);
    expect(isWithinHoldWindow("12:00", "09:00")).toBe(false);
  });
});
