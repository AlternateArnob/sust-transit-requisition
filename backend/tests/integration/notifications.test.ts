import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createUser as insertUser } from "../helpers/factories.js";
import { createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const get = (user: Row, path: string) => request(app).get(`${BASE}${path}`).set(bearer(user));
const post = (user: Row, path: string) => request(app).post(`${BASE}${path}`).set(bearer(user));

/** A verified, active account (unverified ones cannot use full-scope routes). */
const createUser = (overrides: Row = {}) => insertUser({ is_verified: 1, ...overrides });

let tick = 0;
/** Inserts a notification with strictly increasing `created_at`, so ordering is deterministic. */
async function addNote(recipient: Row, overrides: Row = {}): Promise<string> {
  const id = randomUUID();
  await db("notifications").insert({
    id,
    recipient_user_id: recipient.id,
    type: "Trip Approved",
    message: `Message ${++tick}`,
    link_type: "requisition",
    link_id: "TRS-2026-001",
    created_at: new Date(Date.UTC(2026, 10, 1, 8, 0, 0, 0) + tick * 1000),
    ...overrides,
  });
  return id;
}

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  tick = 0;
});
afterAll(() => db.destroy());

describe("GET /notifications", () => {
  it("lists only the caller's notifications, newest first, in the documented shape", async () => {
    const me = await createUser();
    const other = await createUser();
    const first = await addNote(me, { message: "older" });
    const second = await addNote(me, { type: "Trip Rejected", message: "newer" });
    await addNote(other, { message: "not mine" });

    const res = await get(me, "/notifications");
    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ page: 1, pageSize: 20, total: 2 });
    expect(res.body.data.map((n: { id: string }) => n.id)).toEqual([second, first]);
    expect(res.body.data[0]).toEqual({
      id: second,
      type: "Trip Rejected",
      message: "newer",
      timestamp: "2026-11-01T08:00:02.000Z",
      linkType: "requisition",
      linkId: "TRS-2026-001",
      recipientUserId: me.id,
      isRead: false,
    });
    expect(JSON.stringify(res.body)).not.toContain("not mine");
  });

  it("pages and filters unread", async () => {
    const me = await createUser();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await addNote(me));
    await db("notifications").where({ id: ids[4] }).update({ is_read: 1 }); // the newest is read

    const page = await get(me, "/notifications?page=2&pageSize=2");
    expect(page.body.meta).toEqual({ page: 2, pageSize: 2, total: 5 });
    expect(page.body.data.map((n: { id: string }) => n.id)).toEqual([ids[2], ids[1]]);

    const unread = await get(me, "/notifications?unreadOnly=true");
    expect(unread.body.meta.total).toBe(4);
    expect(unread.body.data.every((n: { isRead: boolean }) => !n.isRead)).toBe(true);
    expect((await get(me, "/notifications?unreadOnly=false")).body.meta.total).toBe(5);
  });

  it("rejects bad query values and unauthenticated or onboarding callers", async () => {
    const me = await createUser();
    expect((await get(me, "/notifications?unreadOnly=maybe")).status).toBe(422);
    expect((await get(me, "/notifications?pageSize=101")).status).toBe(422);
    expect((await get(me, "/notifications?page=0")).status).toBe(422);
    expect((await get(me, "/notifications?bogus=1")).status).toBe(422);
    expect((await request(app).get(`${BASE}/notifications`)).status).toBe(401);
    const onboarding = await request(app)
      .get(`${BASE}/notifications`)
      .set(bearer(me, "onboarding"));
    expect(onboarding.status).toBe(403);
  });
});

describe("GET /notifications/unread-count", () => {
  it("counts the caller's unread notifications only", async () => {
    const me = await createUser();
    const other = await createUser();
    await addNote(me);
    await addNote(me);
    await addNote(me, { is_read: 1 });
    await addNote(other);
    expect((await get(me, "/notifications/unread-count")).body).toEqual({
      count: 2,
      recommendationsCount: 0,
    });
  });

  it("counts unread New Requisition / Resubmission as recommendations for a Department Head only", async () => {
    const head = await createUser({ role: "DepartmentHead" });
    await addNote(head, { type: "New Requisition" });
    await addNote(head, { type: "Resubmission" });
    await addNote(head, { type: "Resubmission", is_read: 1 });
    await addNote(head, { type: "Trip Approved" });
    expect((await get(head, "/notifications/unread-count")).body).toEqual({
      count: 3,
      recommendationsCount: 2,
    });

    const tic = await createStaff("TransportInCharge");
    await addNote(tic, { type: "New Requisition" });
    expect((await get(tic, "/notifications/unread-count")).body).toEqual({
      count: 1,
      recommendationsCount: 0,
    });
  });
});

describe("POST /notifications/:id/read", () => {
  it("marks one of the caller's notifications read and stamps read_at", async () => {
    const me = await createUser();
    const id = await addNote(me);
    const other = await addNote(me);

    const res = await post(me, `/notifications/${id}/read`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, isRead: true });
    const row = await db("notifications").where({ id }).first();
    expect(row.is_read).toBe(1);
    expect(row.read_at).not.toBeNull();
    expect((await db("notifications").where({ id: other }).first()).is_read).toBe(0);

    // Reading again is harmless and keeps the first read time.
    const again = await post(me, `/notifications/${id}/read`);
    expect(again.status).toBe(200);
    expect((await db("notifications").where({ id }).first()).read_at).toBe(row.read_at);
  });

  it("answers 404 for someone else's notification, an unknown id, and 422 for a malformed id", async () => {
    const me = await createUser();
    const other = await createUser();
    const theirs = await addNote(other);

    expect((await post(me, `/notifications/${theirs}/read`)).status).toBe(404);
    expect((await db("notifications").where({ id: theirs }).first()).is_read).toBe(0);
    expect((await post(me, `/notifications/${randomUUID()}/read`)).status).toBe(404);
    expect((await post(me, "/notifications/not-a-uuid/read")).status).toBe(422);
  });
});

describe("POST /notifications/read-all", () => {
  it("marks every unread notification of the caller read and leaves everyone else's alone", async () => {
    const me = await createUser();
    const other = await createUser();
    await addNote(me);
    await addNote(me);
    await addNote(other);

    const res = await post(me, "/notifications/read-all");
    expect(res.status).toBe(204);
    expect(await db("notifications").where({ recipient_user_id: me.id, is_read: 0 })).toHaveLength(
      0,
    );
    expect(
      await db("notifications").where({ recipient_user_id: other.id, is_read: 0 }),
    ).toHaveLength(1);
    expect((await get(me, "/notifications/unread-count")).body.count).toBe(0);
  });
});
