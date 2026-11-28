import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDriver, createVehicle } from "../helpers/factories.js";
import {
  DEPARTMENT,
  createHead,
  createOnboardedUser,
  createStaff,
  officialTrip,
  personalTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const officialBody = () =>
  submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] });
const create = async (user: Row, body: object = submitBody()) =>
  (await request(app).post(`${BASE}/requisitions`).set(bearer(user)).send(body)).body;
const post = (user: Row, path: string, body: object = {}) =>
  request(app).post(`${BASE}${path}`).set(bearer(user)).send(body);
const resubmit = (user: Row, id: string, body: object) =>
  request(app).put(`${BASE}/requisitions/${id}/resubmit`).set(bearer(user)).send(body);
const resubmitBody = (overrides: Row = {}) => ({
  requisitionType: "Personal",
  purpose: "Corrected purpose",
  declarationConfirmed: true,
  trips: [personalTrip()],
  ...overrides,
});
const notes = () => db("notifications").orderBy("created_at").orderBy("id");
const requisitionRow = (id: string) => db("requisitions").where({ id }).first();

/** Assigns an Active vehicle (with a permanent driver) to the trip, through the API. */
async function allocate(tic: Row, tripId: string) {
  const driver = await createDriver();
  const vehicle = await createVehicle({
    category: "Microbus",
    operational_status: "Active",
    available_for_requisition: 1,
    permanent_driver_id: driver.id,
  });
  const res = await request(app)
    .put(`${BASE}/trips/${tripId}/allocation`)
    .set(bearer(tic))
    .send({ vehicleId: vehicle.id });
  expect(res.status).toBe(200);
}

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("POST /requisitions/:id/forward", () => {
  it("needs a vehicle on every trip, then forwards, clears remarks and tells active Administrators only", async () => {
    const tic = await createStaff("TransportInCharge");
    const ta = await createStaff("TransportAdministrator");
    await createStaff("TransportAdministrator", { is_active: 0 });
    const applicant = await createOnboardedUser("Teacher");
    const created = await create(applicant);
    await db("requisitions")
      .where({ id: created.id })
      .update({ transport_office_remarks: "Earlier remark" });

    const blocked = await post(tic, `/requisitions/${created.id}/forward`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toMatchObject({
      code: "INVALID_STATE",
      details: { tripsMissingVehicle: [created.trips[0].id] },
    });
    expect((await requisitionRow(created.id)).status).toBe("Pending on Transport Office");

    await allocate(tic, created.trips[0].id);
    await db("notifications").delete();
    const res = await post(tic, `/requisitions/${created.id}/forward`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("Pending Administrator");
    expect((await requisitionRow(created.id)).transport_office_remarks).toBeNull();

    const rows = await notes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: ta.id,
      type: "Forwarded to Administrator",
      link_id: created.id,
      message: `${applicant.full_name}'s requisition has a vehicle assigned and is ready for your decision.`,
    });
    expect(await db("audit_logs").where({ action: "requisition.forwarded" })).toHaveLength(1);

    // only from the In-Charge queue
    expect((await post(tic, `/requisitions/${created.id}/forward`)).status).toBe(409);
  });

  it("is closed to everyone but the In-Charge, and a draft is a 404", async () => {
    const tic = await createStaff("TransportInCharge");
    const applicant = await createOnboardedUser("Teacher");
    const created = await create(applicant);
    const draft = await create(applicant, { ...submitBody(), mode: "draft" });
    for (const user of [
      applicant,
      await createStaff("TransportAdministrator"),
      await createStaff("SuperAdmin"),
    ]) {
      expect((await post(user, `/requisitions/${created.id}/forward`)).status).toBe(403);
    }
    expect((await post(tic, `/requisitions/${draft.id}/forward`)).status).toBe(404);
  });
});

describe("POST /requisitions/:id/send-back-to-applicant (Transport In-Charge)", () => {
  it("succeeds WITHOUT a note: note is NULL, allocations released, trips Pending, plain message", async () => {
    const tic = await createStaff("TransportInCharge");
    const applicant = await createOnboardedUser("Teacher");
    const created = await create(applicant);
    const tripId = created.trips[0].id;
    await allocate(tic, tripId);
    await db("notifications").delete();

    const res = await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, {});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "Information Requested",
      sentBackBy: "Transport In-Charge",
    });
    expect(res.body.sendBackNote).toBeUndefined();
    expect(res.body.trips[0].status).toBe("Pending");
    expect(res.body.trips[0].allocation).toBeUndefined();

    const row = await requisitionRow(created.id);
    expect(row.send_back_note).toBeNull();
    expect(await db("allocations").where({ requisition_id: created.id })).toHaveLength(0);
    const events = await db("allocation_history").where({ trip_id: tripId }).orderBy("id");
    expect(events.map((e) => e.event)).toEqual(["assigned", "released_on_send_back"]);
    const rows = await notes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: applicant.id,
      type: "Sent Back to Applicant",
      message:
        "Your requisition was sent back by the Transport In-Charge for correction. Please review it, edit and resubmit.",
    });
  });

  it("treats a blank note as no note", async () => {
    const tic = await createStaff("TransportInCharge");
    const created = await create(await createOnboardedUser("Teacher"));
    const res = await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, {
      note: "   ",
    });
    expect(res.status).toBe(200);
    expect((await requisitionRow(created.id)).send_back_note).toBeNull();
  });

  it("stores and announces the note when one is given, and the owner sees it", async () => {
    const tic = await createStaff("TransportInCharge");
    const applicant = await createOnboardedUser("Teacher");
    const created = await create(applicant);
    const res = await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, {
      note: " Wrong date ",
    });
    expect(res.status).toBe(200);
    const own = await request(app).get(`${BASE}/requisitions/${created.id}`).set(bearer(applicant));
    expect(own.body).toMatchObject({
      sendBackNote: "Wrong date",
      sentBackBy: "Transport In-Charge",
    });
    expect(own.body.sentBackAt).toMatch(/Z$/);
    expect((await notes()).at(-1)!.message).toBe(
      "Your requisition was sent back by the Transport In-Charge for correction: Wrong date",
    );
  });

  it("works only from the In-Charge queue (409), is a 404 for drafts and 403 for the Administrator", async () => {
    const tic = await createStaff("TransportInCharge");
    const applicant = await createOnboardedUser("Teacher");
    const created = await create(applicant);
    const draft = await create(applicant, { ...submitBody(), mode: "draft" });
    await db("requisitions").where({ id: created.id }).update({ status: "Pending Administrator" });
    const sendBack = (user: Row, id: string) =>
      post(user, `/requisitions/${id}/send-back-to-applicant`);
    expect((await sendBack(tic, created.id)).status).toBe(409);
    expect((await sendBack(tic, draft.id)).status).toBe(404);
    const ta = await createStaff("TransportAdministrator");
    expect((await sendBack(ta, created.id)).status).toBe(403);
  });
});

describe("PUT /requisitions/:id/resubmit", () => {
  it("(a) recommended, then sent back by the In-Charge: goes straight to the Transport Office", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const tic = await createStaff("TransportInCharge");
    const applicant = await createOnboardedUser("Teacher");
    const created = await create(applicant, officialBody());
    expect(created.status).toBe("Pending Recommendation");
    await post(head, `/requisitions/${created.id}/recommend`);
    await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, { note: "Fix" });
    await db("requisitions").where({ id: created.id }).update({ transport_office_remarks: "old" });
    const before = await requisitionRow(created.id);
    await db("notifications").delete();

    const oldTripId = created.trips[0].id;
    const res = await resubmit(
      applicant,
      created.id,
      resubmitBody({
        requisitionType: "Departmental/Official",
        trips: [officialTrip({ id: oldTripId, startTime: "10:00", endTime: "12:00" })],
      }),
    );
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: created.id,
      status: "Pending on Transport Office",
      purpose: "Corrected purpose",
      recommenderId: head.id,
    });
    expect(res.body.resubmittedAt).toMatch(/Z$/);
    expect(res.body.sendBackNote).toBeUndefined();
    expect(res.body.sentBackBy).toBeUndefined();
    expect(res.body.sentBackAt).toBeUndefined();
    expect(res.body.trips).toHaveLength(1);
    expect(res.body.trips[0]).toMatchObject({
      id: oldTripId,
      status: "Pending",
      startTime: "10:00",
    });

    const row = await requisitionRow(created.id);
    expect(row.transport_office_remarks).toBeNull();
    expect(row.send_back_note).toBeNull();
    expect(row.created_at).toEqual(before.created_at);

    const rows = await notes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipient_user_id: tic.id, type: "Resubmission" });
    expect(await db("audit_logs").where({ action: "requisition.resubmitted" })).toHaveLength(1);
  });

  it("(b) sent back by the head before recommending: goes back to Pending Recommendation and the head", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const tic = await createStaff("TransportInCharge");
    const applicant = await createOnboardedUser("Teacher");
    const created = await create(applicant, officialBody());
    await post(head, `/requisitions/${created.id}/send-back-to-applicant`, {
      remarks: "Add route",
    });
    await db("notifications").delete();

    const res = await resubmit(
      applicant,
      created.id,
      resubmitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] }),
    );
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("Pending Recommendation");
    const rows = await notes();
    expect(rows.map((n) => [n.recipient_user_id, n.type])).toEqual([[head.id, "Resubmission"]]);
    expect(rows.some((n) => n.recipient_user_id === tic.id)).toBe(false);
  });

  it("validates like a submission (422, nothing changes) and works only for the owner from Information Requested", async () => {
    const tic = await createStaff("TransportInCharge");
    const applicant = await createOnboardedUser("Teacher");
    const stranger = await createOnboardedUser("Teacher");
    const created = await create(applicant);

    // wrong status
    expect((await resubmit(applicant, created.id, resubmitBody())).status).toBe(409);

    await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, { note: "Fix" });
    expect((await resubmit(stranger, created.id, resubmitBody())).status).toBe(404);
    expect((await resubmit(applicant, "TRS-2031-999", resubmitBody())).status).toBe(404);

    const bad = await resubmit(
      applicant,
      created.id,
      resubmitBody({ declarationConfirmed: false, trips: [personalTrip(), personalTrip()] }),
    );
    expect(bad.status).toBe(422);
    expect(bad.body.error.details.map((d: { path: string }) => d.path)).toEqual(
      expect.arrayContaining(["declarationConfirmed", "trips"]),
    );
    const row = await requisitionRow(created.id);
    expect(row.status).toBe("Information Requested");
    expect(row.send_back_note).toBe("Fix");

    // TIC cannot resubmit; ok for the owner, and only once
    expect((await resubmit(tic, created.id, resubmitBody())).status).toBe(403);
    expect((await resubmit(applicant, created.id, resubmitBody())).status).toBe(200);
    expect((await resubmit(applicant, created.id, resubmitBody())).status).toBe(409);
  });
});
