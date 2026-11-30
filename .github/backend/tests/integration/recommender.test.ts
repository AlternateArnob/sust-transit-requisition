import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import {
  DEPARTMENT,
  createHead,
  createOnboardedUser,
  createStaff,
  officialTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const officialBody = () =>
  submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] });
const create = async (user: Row, body: object = officialBody()) =>
  (await request(app).post(`${BASE}/requisitions`).set(bearer(user)).send(body)).body;
const act = (user: Row, id: string, action: string, body: object = {}) =>
  request(app).post(`${BASE}/requisitions/${id}/${action}`).set(bearer(user)).send(body);
const list = (user: Row, path: string) =>
  request(app).get(`${BASE}/recommender${path}`).set(bearer(user));
const ids = (res: request.Response): string[] => res.body.data.map((r: { id: string }) => r.id);
const notes = () => db("notifications").orderBy("created_at").orderBy("id");

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("inbox, count and history", () => {
  it("shows only Pending Recommendation requisitions of the head's own scope, not the head's own", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const physicsHead = await createHead({ department: "Physics" });
    const teacher = await createOnboardedUser("Teacher");
    const physicist = await createOnboardedUser("Teacher", { department: "Physics" });
    const headAsApplicant = await createOnboardedUser("Teacher", {
      role: "DepartmentHead",
      head_of_department: DEPARTMENT,
    });

    const mine = await create(teacher);
    const other = await create(physicist);
    await create(headAsApplicant); // a head's own requisition goes straight to the Transport Office
    const direct = await create(teacher, submitBody()); // Personal: no recommendation needed
    await create(teacher, { ...officialBody(), mode: "draft" });

    expect(direct.status).toBe("Pending on Transport Office");
    expect(ids(await list(head, "/inbox"))).toEqual([mine.id]);
    expect(ids(await list(physicsHead, "/inbox"))).toEqual([other.id]);
    expect((await list(head, "/inbox/count")).body).toEqual({ count: 1 });
    expect(ids(await list(headAsApplicant, "/inbox"))).toEqual([mine.id]); // not its own
  });

  it("never lists a head's own requisition in the inbox, even if one is pending", async () => {
    const head = await createOnboardedUser("Teacher", {
      role: "DepartmentHead",
      head_of_department: DEPARTMENT,
    });
    const own = await create(head);
    await db("requisitions").where({ id: own.id }).update({ status: "Pending Recommendation" });
    expect((await list(head, "/inbox")).body.data).toEqual([]);
    expect((await list(head, "/inbox/count")).body).toEqual({ count: 0 });
    expect((await act(head, own.id, "recommend")).status).toBe(404);
  });

  it("matches the scope by office too, ignoring case", async () => {
    const officeHead = await createHead({ office: "REGISTRAR OFFICE" });
    const officer = await createOnboardedUser("Officer");
    const created = await create(officer);
    expect(ids(await list(officeHead, "/inbox"))).toEqual([created.id]);
  });

  it("'Recommended by me' lists only my own recommendations", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const colleague = await createHead({ department: DEPARTMENT });
    const teacher = await createOnboardedUser("Teacher");
    const a = await create(teacher);
    const b = await create(teacher);
    await act(head, a.id, "recommend");
    await act(colleague, b.id, "recommend");
    expect(ids(await list(head, "/history"))).toEqual([a.id]);
    expect((await list(head, "/inbox/count")).body).toEqual({ count: 0 });
  });

  it("is closed to other roles", async () => {
    for (const user of [await createOnboardedUser(), await createStaff("TransportInCharge")]) {
      expect((await list(user, "/inbox")).status).toBe(403);
      expect((await list(user, "/history")).status).toBe(403);
      expect((await list(user, "/inbox/count")).status).toBe(403);
    }
    expect((await request(app).get(`${BASE}/recommender/inbox`)).status).toBe(401);
  });
});

describe("recommend", () => {
  it("applicant -> head recommends -> Transport In-Charge queue", async () => {
    const head = await createHead({ department: DEPARTMENT }, { full_name: "Dr. Head" });
    const tic = await createStaff("TransportInCharge");
    await createStaff("TransportInCharge", { is_active: 0 });
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher);
    await db("notifications").delete();

    const res = await act(head, created.id, "recommend", { message: " Please approve " });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "Recommended",
      recommenderId: head.id,
      recommenderName: "Dr. Head",
      recommenderMessage: "Please approve",
    });
    expect(res.body.recommendedAt).toMatch(/Z$/);

    const rows = await notes();
    expect(rows).toHaveLength(2);
    expect(rows.find((n) => n.recipient_user_id === tic.id)).toMatchObject({
      type: "New Requisition",
      link_id: created.id,
    });
    expect(rows.find((n) => n.recipient_user_id === teacher.id)).toMatchObject({
      type: "Recommendation",
      message:
        "Your requisition was recommended by Dr. Head and forwarded to the Transport Office.",
    });
    const [log] = await db("audit_logs").where({ action: "requisition.recommended" });
    expect(log).toMatchObject({ actor_user_id: head.id, entity_id: created.id });
    expect(log.before_json).toEqual({ status: "Pending Recommendation" });

    // the In-Charge can now open it, and the applicant sees the recommendation
    const seen = await request(app).get(`${BASE}/requisitions/${created.id}`).set(bearer(tic));
    expect(seen.body.status).toBe("Recommended");
  });

  it("works only from Pending Recommendation: the second call is 409", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const created = await create(await createOnboardedUser("Teacher"));
    expect((await act(head, created.id, "recommend")).status).toBe(200);
    const again = await act(head, created.id, "recommend");
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("INVALID_STATE");
  });

  it("two heads recommending at once: one 200, one 409, one set of notifications", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const colleague = await createHead({ department: DEPARTMENT });
    await createStaff("TransportInCharge");
    const created = await create(await createOnboardedUser("Teacher"));
    await db("notifications").delete();
    const results = await Promise.all([
      act(head, created.id, "recommend"),
      act(colleague, created.id, "recommend"),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await notes()).toHaveLength(2);
    expect(await db("audit_logs").where({ action: "requisition.recommended" })).toHaveLength(1);
  });

  it("is a 404 for a head out of scope, for a draft and for an unknown number", async () => {
    const outsider = await createHead({ department: "Physics" });
    const head = await createHead({ department: DEPARTMENT });
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher);
    const draft = await create(teacher, { ...officialBody(), mode: "draft" });
    for (const [user, id] of [
      [outsider, created.id],
      [head, draft.id],
      [head, "TRS-2031-999"],
    ] as const) {
      expect((await act(user, id, "recommend")).status).toBe(404);
    }
    expect((await db("requisitions").where({ id: created.id }).first()).status).toBe(
      "Pending Recommendation",
    );
  });

  it("is closed to applicants and the Transport Office (403)", async () => {
    const created = await create(await createOnboardedUser("Teacher"));
    for (const user of [await createOnboardedUser(), await createStaff("TransportInCharge")]) {
      expect((await act(user, created.id, "recommend")).status).toBe(403);
    }
  });

  it("rejects unknown fields with 422", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const created = await create(await createOnboardedUser("Teacher"));
    expect((await act(head, created.id, "recommend", { status: "Approved" })).status).toBe(422);
  });
});

describe("reject", () => {
  it("rejects the requisition and its trips, and tells only the applicant", async () => {
    const head = await createHead({ department: DEPARTMENT }, { full_name: "Dr. Head" });
    await createStaff("TransportInCharge");
    await createStaff("SuperAdmin");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher);
    await db("notifications").delete();

    const res = await act(head, created.id, "reject", {
      reason: "Schedule conflict",
      remarks: "Exam week",
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("Rejected");
    expect(res.body.trips[0]).toMatchObject({
      status: "Rejected",
      rejectionReason: "Schedule conflict",
      rejectionRemarks: "Exam week",
    });
    const rows = await notes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: teacher.id,
      type: "Recommendation",
      message: "Your requisition was rejected by Dr. Head: Schedule conflict — Exam week.",
    });
    expect((await act(head, created.id, "reject", { reason: "Other" })).status).toBe(409);
    expect((await act(head, created.id, "recommend")).status).toBe(409);
  });

  it("needs a valid reason, and hides out-of-scope requisitions", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const outsider = await createHead({ department: "Physics" });
    const created = await create(await createOnboardedUser("Teacher"));
    expect((await act(head, created.id, "reject", {})).status).toBe(422);
    expect((await act(head, created.id, "reject", { reason: "Because" })).status).toBe(422);
    expect((await act(outsider, created.id, "reject", { reason: "Other" })).status).toBe(404);
    expect((await db("requisitions").where({ id: created.id }).first()).status).toBe(
      "Pending Recommendation",
    );
  });
});

describe("send back to the applicant (Department Head)", () => {
  it("needs a note (422), then returns it to the applicant with the trips pending", async () => {
    const head = await createHead({ department: DEPARTMENT }, { full_name: "Dr. Head" });
    await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher);
    await db("notifications").delete();

    for (const body of [{}, { remarks: "   " }]) {
      const bad = await act(head, created.id, "send-back-to-applicant", body);
      expect(bad.status).toBe(422);
      expect(bad.body.error.details[0].path).toBe("remarks");
    }

    const res = await act(head, created.id, "send-back-to-applicant", {
      remarks: "Add the route",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "Information Requested",
      sendBackNote: "Add the route",
      sentBackBy: "Dr. Head",
    });
    expect(res.body.sentBackAt).toMatch(/Z$/);
    expect(res.body.trips[0].status).toBe("Pending");
    const rows = await notes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: teacher.id,
      type: "Sent Back to Applicant",
      message: "Your requisition was sent back by Dr. Head: Add the route",
    });
    expect((await act(head, created.id, "send-back-to-applicant", { note: "x" })).status).toBe(409);
  });

  it("accepts `note` as the field name, and hides out-of-scope requisitions", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const outsider = await createHead({ department: "Physics" });
    const created = await create(await createOnboardedUser("Teacher"));
    expect((await act(outsider, created.id, "send-back-to-applicant", { note: "x" })).status).toBe(
      404,
    );
    expect((await act(head, created.id, "send-back-to-applicant", { note: "Fix" })).status).toBe(
      200,
    );
  });
});
