import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { listAuditLogsQuery } from "../../src/modules/audit/audit.schemas.js";
import { db, truncateAll } from "../helpers/db.js";
import { createUser } from "../helpers/factories.js";
import { createOnboardedUser, createHead, createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

// Part 1 §19.2 / Part 2 Step 21: GET /audit-logs is Super Admin only and read-only.

const BASE = env.API_BASE_PATH;
const app = createApp();
type Row = Record<string, unknown>;

const list = (user?: Row, query = "") => {
  const req = request(app).get(`${BASE}/audit-logs${query}`);
  return user ? req.set(bearer(user)) : req;
};

interface Seed {
  actor?: Row;
  action: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  createdAt?: string;
  ip?: string;
  requestId?: string;
}

/** Inserts one audit row; `createdAt` is a UTC instant. */
async function seedRow(seed: Seed): Promise<void> {
  await db("audit_logs").insert({
    actor_user_id: seed.actor?.id ?? null,
    actor_role: seed.actor?.role ?? null,
    action: seed.action,
    entity_type: seed.entityType ?? "user",
    entity_id: seed.entityId ?? "e1",
    before_json: seed.before === undefined ? null : JSON.stringify(seed.before),
    after_json: seed.after === undefined ? null : JSON.stringify(seed.after),
    ip: seed.ip ?? null,
    request_id: seed.requestId ?? null,
    created_at: new Date(seed.createdAt ?? "2026-11-20T10:00:00.000Z"),
  });
}

const actions = (res: request.Response): string[] =>
  res.body.data.map((row: { action: string }) => row.action);

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("GET /audit-logs - access", () => {
  it("is open to a Super Admin only", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    expect((await list(superAdmin)).status).toBe(200);

    for (const user of [
      await createStaff("TransportInCharge"),
      await createStaff("TransportAdministrator"),
      await createOnboardedUser("Teacher"),
      await createHead({ department: "Physics" }),
    ]) {
      const res = await list(user);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }
  });

  it("needs a login, and refuses an onboarding token", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    expect((await list()).status).toBe(401);
    expect(
      (await request(app).get(`${BASE}/audit-logs`).set(bearer(superAdmin, "onboarding"))).status,
    ).toBe(403);
  });

  it("is read-only: no route changes or removes an entry", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    await seedRow({ action: "a.b" });
    const id = String((await db("audit_logs").first("id")).id);

    for (const res of [
      await request(app).post(`${BASE}/audit-logs`).set(bearer(superAdmin)).send({}),
      await request(app).put(`${BASE}/audit-logs/${id}`).set(bearer(superAdmin)).send({}),
      await request(app).patch(`${BASE}/audit-logs/${id}`).set(bearer(superAdmin)).send({}),
      await request(app).delete(`${BASE}/audit-logs/${id}`).set(bearer(superAdmin)),
      await request(app).delete(`${BASE}/audit-logs`).set(bearer(superAdmin)),
    ]) {
      expect(res.status).toBe(404);
    }
    expect(await db("audit_logs")).toHaveLength(1);
  });
});

describe("GET /audit-logs - content", () => {
  it("returns entries newest first with before/after as JSON", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    await seedRow({ action: "first", createdAt: "2026-11-20T10:00:00.000Z" });
    await seedRow({
      actor: superAdmin,
      action: "user.role_changed",
      entityId: "u-1",
      before: { role: "Applicant" },
      after: { role: "TransportInCharge" },
      ip: "10.1.2.3",
      requestId: "req-7",
      createdAt: "2026-11-25T08:00:00.123Z",
    });

    const res = await list(superAdmin);

    expect(res.status).toBe(200);
    expect(actions(res)).toEqual(["user.role_changed", "first"]);
    expect(res.body.data[0]).toEqual({
      id: expect.stringMatching(/^\d+$/),
      actorUserId: superAdmin.id,
      actorRole: "SuperAdmin",
      action: "user.role_changed",
      entityType: "user",
      entityId: "u-1",
      before: { role: "Applicant" },
      after: { role: "TransportInCharge" },
      ip: "10.1.2.3",
      requestId: "req-7",
      createdAt: "2026-11-25T08:00:00.123Z",
    });
    expect(res.body.data[1]).toMatchObject({
      actorUserId: null,
      actorRole: null,
      before: null,
      after: null,
      ip: null,
      requestId: null,
    });
    expect(res.body.meta).toEqual({ page: 1, pageSize: 20, total: 2 });
  });

  it("pages through the entries without repeating or skipping one", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    // Same timestamp: the order must still be total.
    for (let i = 1; i <= 5; i += 1) await seedRow({ action: `e${i}` });

    const first = await list(superAdmin, "?pageSize=2&page=1");
    const second = await list(superAdmin, "?pageSize=2&page=2");
    const third = await list(superAdmin, "?pageSize=2&page=3");

    expect(first.body.meta).toEqual({ page: 1, pageSize: 2, total: 5 });
    expect(actions(first)).toEqual(["e5", "e4"]);
    expect(actions(second)).toEqual(["e3", "e2"]);
    expect(actions(third)).toEqual(["e1"]);
  });

  it("never contains a password hash or token for the audited auth events", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    await seedRow({ action: "auth.login_failed", after: { email: "a@sust.edu", reason: "x" } });
    const text = JSON.stringify((await list(superAdmin)).body);
    expect(text).not.toMatch(/password_hash|passwordHash|token/i);
  });
});

describe("GET /audit-logs - filters", () => {
  it("filters by entity type and id, actor and action, alone and combined", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    const other = await createUser({ role: "TransportInCharge" });
    await seedRow({
      actor: superAdmin,
      action: "vehicle.created",
      entityType: "vehicle",
      entityId: "v1",
    });
    await seedRow({
      actor: other,
      action: "vehicle.updated",
      entityType: "vehicle",
      entityId: "v1",
    });
    await seedRow({
      actor: other,
      action: "vehicle.updated",
      entityType: "vehicle",
      entityId: "v2",
    });
    await seedRow({ actor: other, action: "driver.created", entityType: "driver", entityId: "d1" });

    const q = async (query: string) => actions(await list(superAdmin, `?${query}`)).sort();

    expect(await q("entityType=vehicle")).toEqual([
      "vehicle.created",
      "vehicle.updated",
      "vehicle.updated",
    ]);
    expect(await q("entityType=vehicle&entityId=v1")).toEqual([
      "vehicle.created",
      "vehicle.updated",
    ]);
    expect(await q(`actorId=${other.id}`)).toEqual([
      "driver.created",
      "vehicle.updated",
      "vehicle.updated",
    ]);
    expect(await q("action=driver.created")).toEqual(["driver.created"]);
    expect(await q(`entityType=vehicle&entityId=v1&actorId=${other.id}`)).toEqual([
      "vehicle.updated",
    ]);
    expect(await q("entityType=vehicle&entityId=nothing")).toEqual([]);
  });

  it("treats a date as a whole Asia/Dhaka day (UTC+6) and an instant exactly", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    // 2026-11-29 18:30 UTC is 2026-11-30 00:30 in Dhaka.
    await seedRow({ action: "dhaka-30-early", createdAt: "2026-11-29T18:30:00.000Z" });
    // 2026-11-30 17:59:59.999 UTC is still 2026-11-30 23:59:59.999 in Dhaka.
    await seedRow({ action: "dhaka-30-late", createdAt: "2026-11-30T17:59:59.999Z" });
    // 2026-11-29 17:59:59.999 UTC is the last moment of 2026-11-29 in Dhaka.
    await seedRow({ action: "dhaka-29-late", createdAt: "2026-11-29T17:59:59.999Z" });
    await seedRow({ action: "dhaka-12-01", createdAt: "2026-11-30T18:00:00.000Z" });

    const q = async (query: string) => actions(await list(superAdmin, `?${query}`)).sort();

    expect(await q("from=2026-11-30&to=2026-11-30")).toEqual(["dhaka-30-early", "dhaka-30-late"]);
    expect(await q("from=2026-11-30")).toEqual(["dhaka-12-01", "dhaka-30-early", "dhaka-30-late"]);
    expect(await q("to=2026-11-29")).toEqual(["dhaka-29-late"]);
    expect(await q("from=2026-11-29T18:30:00.000Z&to=2026-11-29T18:30:00.000Z")).toEqual([
      "dhaka-30-early",
    ]);
    expect(await q("from=2026-11-30T17%3A59%3A59.999Z")).toEqual(["dhaka-12-01", "dhaka-30-late"]);
  });

  it("rejects bad filters with 422", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    const bad = [
      "actorId=not-a-uuid",
      "from=yesterday",
      "from=2026-02-30",
      "to=2026-11-30T10:00:00", // an instant needs an offset
      "from=2026-12-01&to=2026-11-01",
      "from=2026-11-30T10:00:00Z&to=2026-11-30T09:00:00Z",
      "pageSize=101",
      "page=0",
      "unknown=1",
    ];
    for (const query of bad) {
      const res = await list(superAdmin, `?${query}`);
      expect(res.status, query).toBe(422);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });
});

describe("listAuditLogsQuery", () => {
  it("allows from and to to be the same day or the same instant", () => {
    expect(listAuditLogsQuery.safeParse({ from: "2026-11-30", to: "2026-11-30" }).success).toBe(
      true,
    );
    expect(
      listAuditLogsQuery.safeParse({ from: "2026-11-30T10:00:00Z", to: "2026-11-30T10:00:00Z" })
        .success,
    ).toBe(true);
  });
});
