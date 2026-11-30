import type { Knex } from "knex";

// Part 2 Step 24, item 3 (performance pass). `EXPLAIN` on the queries behind the busiest endpoints
// (scripts/perf/profile.ts, 4,000 requisitions) found two full table scans; every other query
// already used an index from Part 1 §10.2.
//
// - allocations by date. The guard that decides whether a vehicle is free reads "every allocation
//   on this date" (listAllocationLikesOnDate: assign, approve, vehicle options, schedule lookup,
//   today's allocations on the dashboard). §10.2 only has (vehicle_id, alloc_date, start_time),
//   which cannot answer a question that does not name the vehicle. The table gains a row for every
//   allocated trip and is read inside the allocation transaction, so a scan there would slow down
//   and hold locks for longer as it grows.
// - audit log by time. `GET /audit-logs` sorts by created_at, which no index covered, so the
//   default list and every date range read and sorted the whole table (the fastest-growing one:
//   several rows per requisition). InnoDB appends the primary key to the index, so this one index
//   also serves `ORDER BY created_at DESC, id DESC`.
export async function up(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE allocations ADD KEY ix_alloc_date (alloc_date, start_time)");
  await knex.raw("ALTER TABLE audit_logs ADD KEY ix_audit_created (created_at)");
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE allocations DROP KEY ix_alloc_date");
  await knex.raw("ALTER TABLE audit_logs DROP KEY ix_audit_created");
}
