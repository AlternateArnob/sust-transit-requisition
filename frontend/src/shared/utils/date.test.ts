import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime, formatTime, todayInDhaka } from "./date";

describe("date formatting (Dhaka time)", () => {
  it("shows an instant in Dhaka time, whatever the device's zone", () => {
    // 18:30 UTC is 00:30 the next day in Dhaka (UTC+6).
    expect(formatDate("2026-12-09T18:30:00Z")).toBe("10 Dec 2026");
    expect(formatTime("2026-12-09T18:30:00Z")).toMatch(/^12:30\s?am$/i);
    expect(formatDateTime("2026-12-10T09:05:00Z")).toMatch(/^10 Dec 2026, 3:05\s?pm$/i);
  });

  it("never shifts a calendar date", () => {
    expect(formatDate("2026-12-10")).toBe("10 Dec 2026");
    expect(formatDate("2026-01-01")).toBe("1 Jan 2026");
  });

  it("shows a dash for missing or invalid values", () => {
    expect(formatDate(undefined)).toBe("—");
    expect(formatDate("not a date")).toBe("—");
    expect(formatDateTime(null)).toBe("—");
  });

  it("gives today's date in Dhaka", () => {
    expect(todayInDhaka(new Date("2026-12-09T18:30:00Z"))).toBe("2026-12-10");
    expect(todayInDhaka(new Date("2026-12-09T17:59:00Z"))).toBe("2026-12-09");
  });
});
