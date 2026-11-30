// Times the queries behind the busiest endpoints and runs EXPLAIN on every SELECT they issue
// (Part 2 Step 24, item 3). It prints one line per scenario: the time of a warm second run, the
// number of SELECTs, and under "!" every table access that is a full scan or needs a filesort or
// a temporary table. Needs the synthetic data of scripts/perf/seed.sql; see the header there.

import { env } from "../../src/config/env.js";
import { db } from "../../src/db/knex.js";
import type { AuthUser } from "../../src/middleware/auth.js";
import { findUserById } from "../../src/modules/users/user.repository.js";
import * as admin from "../../src/modules/requisitions/adminRequisition.service.js";
import { adminListQuery } from "../../src/modules/requisitions/adminRequisition.schemas.js";
import * as notifications from "../../src/modules/notifications/notification.service.js";
import { notificationListQuery } from "../../src/modules/notifications/notification.schemas.js";
import * as recommender from "../../src/modules/requisitions/recommender.service.js";
import * as requisitions from "../../src/modules/requisitions/requisition.service.js";
import * as allocations from "../../src/modules/allocations/allocation.service.js";
import { listAllocationLikesOnDate } from "../../src/modules/allocations/allocation.repository.js";
import * as dashboard from "../../src/modules/dashboard/dashboard.service.js";
import * as audit from "../../src/modules/audit/audit.service.js";
import { listAuditLogsQuery } from "../../src/modules/audit/audit.schemas.js";
import * as mileage from "../../src/modules/mileage/mileage.service.js";
import { mileageListQuery } from "../../src/modules/mileage/mileage.schemas.js";

if (!env.DB_NAME.endsWith("_perf")) {
  console.error(
    `Refusing to run: DB_NAME is "${env.DB_NAME}", not a scratch database ending in _perf.`,
  );
  process.exit(1);
}

async function userBy(where: Record<string, unknown>): Promise<AuthUser> {
  const row = await db("users").where(where).first();
  const record = (await findUserById(row.id))!;
  return {
    id: record.id,
    email: record.email,
    role: record.role,
    scope: "full",
    record,
  } as AuthUser;
}

type Q = { sql: string; bindings: unknown[] };
let captured: Q[] = [];
db.on("query", (q: Q) => captured.push({ sql: q.sql, bindings: q.bindings }));

const rows: string[] = [];
async function scenario(name: string, fn: () => Promise<unknown>) {
  await fn(); // warm-up: opens the pooled connection and fills the buffer pool
  captured = [];
  const t0 = performance.now();
  await fn();
  const ms = performance.now() - t0;
  const queries = captured.filter((q) => /^\s*select/i.test(q.sql));
  const flags: string[] = [];
  for (const q of queries) {
    const [plan] = (await db.raw(`EXPLAIN ${q.sql}`, q.bindings as never)) as [
      Array<Record<string, unknown>>,
    ];
    for (const p of plan) {
      const bad = p.type === "ALL" || /filesort|temporary/i.test(String(p.Extra ?? ""));
      if (bad)
        flags.push(
          `${p.table}: type=${p.type} key=${p.key ?? "-"} rows~${p.rows} ${p.Extra ?? ""}`,
        );
    }
  }
  rows.push(
    `${ms.toFixed(0).padStart(5)} ms  ${String(queries.length).padStart(2)} q  ${name}${flags.length ? "\n         ! " + flags.join("\n         ! ") : ""}`,
  );
}

const tic = await userBy({ role: "TransportInCharge" });
const ta = await userBy({ role: "TransportAdministrator" });
const head = await userBy({ email: "head1@sust.edu" });
const applicant = await userBy({ email: "app1@sust.edu" });
const q = (tab: string, extra: object = {}) => adminListQuery.parse({ tab, ...extra });
const trip = await db("trips as t")
  .join("allocations as a", "a.trip_id", "t.id")
  .first("t.id", "t.trip_date");
const pendingTrip = await db("trips").where({ status: "Pending" }).first("id");

await scenario("admin list: TIC queue (page 1)", () => admin.list(tic, q("queue")));
await scenario("admin list: TA queue (page 1)", () => admin.list(ta, q("queue")));
await scenario("admin list: tab=all page 1", () => admin.list(tic, q("all")));
await scenario("admin list: tab=approved page 1", () => admin.list(tic, q("approved")));
await scenario("admin list: tab=all, search q=Seed", () =>
  admin.list(tic, q("all", { q: "Seed" })),
);
await scenario("notifications: page 1", () =>
  notifications.listOwn(applicant, notificationListQuery.parse({})),
);
await scenario("notifications: unread only", () =>
  notifications.listOwn(applicant, notificationListQuery.parse({ unreadOnly: "true" })),
);
await scenario("notifications: unread count", () => notifications.unreadCount(applicant));
await scenario("applicant: my requisitions", () => requisitions.listMine(applicant));
await scenario("head: recommender inbox", () => recommender.inbox(head));
await scenario("head: recommender history", () => recommender.history(head));
await scenario("allocation guard: allocations on one date", () =>
  listAllocationLikesOnDate(trip.trip_date as string),
);
await scenario("allocation: vehicle options for a pending trip", () =>
  allocations.vehicleOptions(pendingTrip.id),
);
await scenario("dashboard: operations (TIC)", () => dashboard.operations(tic));
await scenario("dashboard: applicant", () => dashboard.applicant(applicant));
await scenario("audit: default list (no filter)", () =>
  audit.listAuditLogs(listAuditLogsQuery.parse({})),
);
await scenario("audit: by entity", () =>
  audit.listAuditLogs(
    listAuditLogsQuery.parse({ entityType: "requisition", entityId: "TRS-2026-00007" }),
  ),
);
await scenario("audit: by action only", () =>
  audit.listAuditLogs(listAuditLogsQuery.parse({ action: "trip.approved" })),
);
await scenario("audit: by date range", () =>
  audit.listAuditLogs(listAuditLogsQuery.parse({ from: "2026-11-01", to: "2026-11-10" })),
);
await scenario("mileage: awaiting", () => mileage.awaiting(mileageListQuery.parse({})));
await scenario("mileage: entries", () => mileage.listEntries(mileageListQuery.parse({})));
await scenario("mileage: mine", () => mileage.mine(applicant));

console.log(rows.join("\n"));
await db.destroy();
