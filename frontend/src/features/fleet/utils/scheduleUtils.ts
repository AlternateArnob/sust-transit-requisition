import { type StudentTransportSchedule, type Weekday, WEEKDAYS } from "@/types";

/** Sunday first, the order of `Date.getDay()`. */
const WEEKDAY_INDEX = WEEKDAYS;

export function getWeekdayFromDate(dateString: string): Weekday {
  const date = new Date(`${dateString}T00:00:00`);
  return WEEKDAY_INDEX[date.getDay()] ?? WEEKDAY_INDEX[0];
}

export function formatTimeDisplay(time: string): string {
  const [hoursStr = "", minutes = "00"] = time.split(":");
  let hours = parseInt(hoursStr, 10);
  if (Number.isNaN(hours)) return time;
  const period = hours >= 12 ? "PM" : "AM";

  hours = hours % 12;

  if (hours === 0) {
    hours = 12;
  }

  return `${hours}:${minutes} ${period}`;
}

const WEEKDAY_FULL: Record<Weekday, string> = {
  Sun: "Sunday",
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
};

/*
 * Returns the scheduled weekdays as Weekday[] in Sun..Sat order.
 * Days that have no schedule entry are excluded.
 */
export function getScheduledDays(schedule: StudentTransportSchedule): Weekday[] {
  return WEEKDAY_INDEX.filter((day) => Boolean(schedule[day]));
}

/*
 * Compresses a set of scheduled weekdays into a compact label
 * like "Sun–Thu" or "Sun, Wed, Fri".
 *
 * Falls back to "—" when no days are scheduled.
 */
export function formatScheduledDays(schedule: StudentTransportSchedule): string {
  const days = getScheduledDays(schedule);

  if (days.length === 0) {
    return "—";
  }

  /*
   * Find the longest contiguous weekday run and emit it as a
   * compact range like "Sun–Thu".
   */
  let runStart = 0;
  let bestStart = 0;
  let bestEnd = -1;

  days.forEach((day, i) => {
    const prevIndex = WEEKDAY_INDEX.indexOf(day);
    const next = days[i + 1];
    const nextIndex = next ? WEEKDAY_INDEX.indexOf(next) : -1;
    const isContiguous = nextIndex === prevIndex + 1;

    const runEnd = isContiguous ? i + 1 : i;

    if (runEnd - runStart >= 2) {
      if (bestEnd - bestStart < runEnd - runStart) {
        bestStart = runStart;
        bestEnd = runEnd;
      }
    }

    if (!isContiguous) {
      runStart = i + 1;
    }
  });

  const firstDay = days[bestStart];
  const lastDay = days[bestEnd];
  if (firstDay && lastDay) {
    const firstFull = WEEKDAY_FULL[firstDay];
    const lastFull = WEEKDAY_FULL[lastDay];

    const common = findCommonSuffix(firstFull, lastFull);

    if (common.length > 0) {
      return firstFull.slice(0, firstFull.length - common.length) + "–" + lastDay;
    }
  }

  return days.join(", ");
}

function findCommonSuffix(a: string, b: string): string {
  let i = 0;

  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) {
    i++;
  }

  return a.slice(a.length - i);
}
