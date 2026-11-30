import { ApiError } from "./client";

// The server refuses a change that would break an allocation (Part 1 §11.9) with a `409`. The client
// never decides this itself: it only shows what the server says. The sentence in `message` is shown
// as it is, and the extra data in `details` says which rule or which trips are the reason:
//
//   VEHICLE_NOT_ELIGIBLE               assigning (or approving) a vehicle. `message` is generic; the
//                                      rule that failed is only in `details.blockers`.
//   VEHICLE_HAS_UPCOMING_ALLOCATIONS   taking a vehicle out of use.        `details.allocations`
//   OFFDAY_CLASHES_WITH_ALLOCATIONS    an off-day on an allocated day.      `details.allocations`
//   SCHEDULE_CLASHES_WITH_ALLOCATIONS  a student-transport time that is    `details.allocations`
//                                      still busy when a trip starts.

export const GUARD_CONFLICT_CODES = [
  "VEHICLE_NOT_ELIGIBLE",
  "VEHICLE_HAS_UPCOMING_ALLOCATIONS",
  "OFFDAY_CLASHES_WITH_ALLOCATIONS",
  "SCHEDULE_CLASHES_WITH_ALLOCATIONS",
] as const;

export type GuardConflictCode = (typeof GUARD_CONFLICT_CODES)[number];

/** One allocation that stands in the way (`details.allocations[]`). */
export interface ConflictingAllocation {
  allocationId: string;
  requisitionId: string;
  tripId: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:mm`. */
  startTime: string;
  endTime: string;
}

export interface GuardConflict {
  code: GuardConflictCode;
  /** The server's own sentence, shown as it is. */
  message: string;
  /** The rules the vehicle breaks (`VEHICLE_NOT_ELIGIBLE`); empty for the other codes. */
  blockers: string[];
  /** The trips that must be reassigned first, earliest first; empty for `VEHICLE_NOT_ELIGIBLE`. */
  allocations: ConflictingAllocation[];
}

const isGuardCode = (code: string): code is GuardConflictCode =>
  (GUARD_CONFLICT_CODES as readonly string[]).includes(code);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stringList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "")
    : [];

/** Keeps only well-formed entries, so one odd item cannot break the whole message. */
function allocationList(value: unknown): ConflictingAllocation[] {
  if (!Array.isArray(value)) return [];
  const result: ConflictingAllocation[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const { allocationId, requisitionId, tripId, date, startTime, endTime } = item;
    if (
      typeof allocationId === "string" &&
      typeof requisitionId === "string" &&
      typeof tripId === "string" &&
      typeof date === "string" &&
      typeof startTime === "string" &&
      typeof endTime === "string"
    ) {
      result.push({ allocationId, requisitionId, tripId, date, startTime, endTime });
    }
  }
  return result.sort((a, b) =>
    `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
  );
}

/**
 * The allocation-guard refusal inside `error`, or `null` for any other error (a validation error,
 * a state conflict, a network failure, ...), which the caller shows with `errorMessage` as before.
 * A guard `409` without usable `details` still returns its message.
 */
export function guardConflict(error: unknown): GuardConflict | null {
  if (!(error instanceof ApiError) || error.status !== 409 || !isGuardCode(error.code)) {
    return null;
  }
  const details = isRecord(error.details) ? error.details : {};
  return {
    code: error.code,
    message: error.message,
    blockers: stringList(details.blockers),
    allocations: allocationList(details.allocations),
  };
}
