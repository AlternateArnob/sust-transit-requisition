/**
 * One place for showing dates and times. The university runs on Dhaka time (requirements §21.3), so
 * every timestamp is shown in `Asia/Dhaka` whatever the device's own time zone is, in one fixed,
 * readable format ("10 Dec 2026", "10 Dec 2026, 3:45 pm").
 */

export const APP_TIME_ZONE = "Asia/Dhaka";
const LOCALE = "en-GB";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const dateFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: APP_TIME_ZONE,
});

/** A calendar date ("2026-12-10") is a day, not an instant: it is never shifted by a time zone. */
const calendarDateFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: APP_TIME_ZONE,
});

const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: APP_TIME_ZONE,
});

const longDateFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: APP_TIME_ZONE,
});

const isoDayFormat = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: APP_TIME_ZONE,
});

function toDate(value: string | Date): Date | null {
  const date =
    typeof value === "string" && DATE_ONLY.test(value)
      ? new Date(`${value}T00:00:00Z`)
      : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "10 Dec 2026". Accepts an ISO timestamp or a calendar date; "—" when missing or invalid. */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = toDate(value);
  if (!date) return "—";
  return typeof value === "string" && DATE_ONLY.test(value)
    ? calendarDateFormat.format(date)
    : dateFormat.format(date);
}

/** "10 Dec 2026, 3:45 pm" in Dhaka time; "—" when missing or invalid. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = toDate(value);
  return date ? dateTimeFormat.format(date) : "—";
}

/** "3:45 pm" in Dhaka time; "—" when missing or invalid. */
export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = toDate(value);
  return date ? timeFormat.format(date) : "—";
}

/** "Thursday, 10 December 2026" for page headers. */
export function formatLongDate(value: string | Date = new Date()): string {
  const date = toDate(value);
  return date ? longDateFormat.format(date) : "—";
}

/** Today's date in Dhaka as "YYYY-MM-DD", the format of `<input type="date">` and the API. */
export function todayInDhaka(now: Date = new Date()): string {
  return isoDayFormat.format(now);
}
