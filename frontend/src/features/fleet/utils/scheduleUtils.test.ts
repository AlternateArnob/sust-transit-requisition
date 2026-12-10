import { describe, expect, it } from "vitest";

import { formatTimeDisplay, getWeekdayFromDate } from "./scheduleUtils";

// Whether a vehicle is free (off-day, student transport, double booking) is decided by the server
// (Part 1 §11.9); this file only formats dates and times for display.

describe("scheduleUtils", () => {
  it("getWeekdayFromDate maps dates to weekdays", () => {
    expect(getWeekdayFromDate("2026-03-10")).toBe("Tue");
  });

  it("formatTimeDisplay uses a 12-hour clock", () => {
    expect(formatTimeDisplay("00:05")).toBe("12:05 AM");
    expect(formatTimeDisplay("13:30")).toBe("1:30 PM");
  });
});
