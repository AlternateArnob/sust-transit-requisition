import { APP_TIME_ZONE } from "../../config/constants.js";
import { db } from "../../db/knex.js";
import type { Trx } from "../../db/transaction.js";
import { formatApplicationNumber } from "../../domain/applicationNumber.js";
import { todayString } from "../../domain/schedule.js";

// The `TRS-YYYY-NNN` sequence (Part 1 §10.4). The year is the server's current year in the
// university time zone, and a number is only ever handed out inside the transaction that inserts
// the requisition, so a rollback gives it back and the sequence has no gaps.

/** The current year in the university's time zone (the clock can be passed in for tests). */
export const currentApplicationYear = (now: Date = new Date()): number =>
  Number(todayString(now, APP_TIME_ZONE).slice(0, 4));

/**
 * Makes sure the year's counter row exists. Run on its own, before the requisition transaction:
 * a plain `INSERT IGNORE` that commits at once, so concurrent first requests of a year never
 * contend while holding the real counter lock.
 */
export async function ensureCounterRow(year: number): Promise<void> {
  await db.raw("INSERT IGNORE INTO requisition_counters (year, last_number) VALUES (?, 0)", [year]);
}

/**
 * The next number of `year`. An `UPDATE` takes the row lock directly (no shared lock to upgrade
 * later, so parallel creates queue up instead of deadlocking) and the lock lasts until `trx`
 * ends: concurrent creates are numbered one after another, and a rollback undoes the increment.
 * `ensureCounterRow(year)` must have run before the transaction started.
 */
export async function reserveApplicationNumber(trx: Trx, year: number): Promise<string> {
  const updated = await trx("requisition_counters")
    .where({ year })
    .update({ last_number: trx.raw("last_number + 1") });
  if (updated !== 1) throw new Error(`requisition_counters has no row for ${year}`);
  const row = await trx("requisition_counters")
    .select<{ last_number: number }[]>("last_number")
    .where({ year })
    .forUpdate()
    .first();
  return formatApplicationNumber(year, Number(row!.last_number));
}

/** What `GET /requisitions/next-number` shows. Display only: the number is final once created. */
export async function previewApplicationNumber(now: Date = new Date()): Promise<string> {
  const year = currentApplicationYear(now);
  const row = await db("requisition_counters")
    .select<{ last_number: number }[]>("last_number")
    .where({ year })
    .first();
  return formatApplicationNumber(year, Number(row?.last_number ?? 0) + 1);
}
