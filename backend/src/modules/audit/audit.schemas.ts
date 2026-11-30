import { z } from "zod";
import { calendarDate } from "../../http/fields.js";
import { paginationShape } from "../../http/pagination.js";

/** A calendar day (Asia/Dhaka) or an exact ISO-8601 instant with an offset, e.g. `2026-11-29T18:00:00Z`. */
const when = z.union([calendarDate(), z.iso.datetime({ offset: true })]);

/** `GET /audit-logs` (Part 1 §19.2, §7.3). */
export const listAuditLogsQuery = z
  .strictObject({
    entityType: z.string().trim().min(1).max(40).optional(),
    entityId: z.string().trim().min(1).max(64).optional(),
    actorId: z.uuid().optional(),
    /** Exact action name such as `user.role_changed`; not in the plan's filter list, but cheap and handy. */
    action: z.string().trim().min(1).max(80).optional(),
    from: when.optional(),
    to: when.optional(),
    ...paginationShape,
  })
  .refine(
    (query) => !query.from || !query.to || toLowerBound(query.from) < toUpperBound(query.to),
    { path: ["to"], message: "`to` must not be before `from`." },
  );

export type ListAuditLogsQuery = z.output<typeof listAuditLogsQuery>;

// The university runs on Asia/Dhaka, which has been a fixed UTC+06:00 (no daylight saving) since 2009.
const DAY_MS = 86_400_000;
const isDay = (value: string): boolean => value.length === 10;

/** Inclusive lower bound: a day starts at 00:00 Dhaka time; an instant is used as given. */
export function toLowerBound(value: string): Date {
  return new Date(isDay(value) ? `${value}T00:00:00+06:00` : value);
}

/** Exclusive upper bound: a day ends where the next one starts; an instant includes its own millisecond. */
export function toUpperBound(value: string): Date {
  if (isDay(value)) return new Date(new Date(`${value}T00:00:00+06:00`).getTime() + DAY_MS);
  return new Date(new Date(value).getTime() + 1);
}
