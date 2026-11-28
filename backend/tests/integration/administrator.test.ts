import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDriver, createVehicle } from "../helpers/factories.js";
import {
  createOnboardedUser,
  createStaff,
  officialTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const post = (user: Row, path: string, body: object = {}) =>
  request(app).post(`${BASE}${path}`).set(bearer(user)).send(body);
const put = (user: Row, path: string, body: object) =>
  request(app).put(`${BASE}${path}`).set(bearer(user)).send(body);
const notes = () => db("notifications").orderBy("created_at").orderBy("id");
const requisitionRow = (id: string) => db("requisitions").where({ id }).first();
const tripRow = (id: string) => db("trips").where({ id }).first();
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A Club requisition (no recommendation needed) with `tripCount` trips, every trip allocated by
 * the In-Charge and the requisition forwarded: it now waits for the Administrator.
 */
async function forwardedRequisition(tripCount = 1) {
  const tic = await createStaff("TransportInCharge");
  const ta = await createStaff("TransportAdministrator");
  const applicant = await createOnboardedUser("Teacher");
  const trips = Array.from({ length: tripCount }, (_, i) =>
    officialTrip({ startTime: `${pad(9 + i * 3)}:00`, endTime: `${pad(11 + i * 3)}:00` }),
  );
  const body = submitBody({ requisitionType: "Club", trips });
  const created = (await post(applicant, "/requisitions", body)).body;
  const tripIds: string[] = created.trips.map((trip: { id: string }) => trip.id);
  const vehicles: Row[] = [];
  for (const tripId of tripIds) vehicles.push(await allocate(tic, tripId));
  expect((await post(tic, `/requisitions/${created.id}/forward`)).status).toBe(200);
  return { tic, ta, applicant, id: created.id as string, tripIds, vehicles };
}

async function allocate(tic: Row, tripId: string): Promise<Row> {
  const driver = await createDriver();
  const vehicle = await createVehicle({
    category: "Microbus",
    operational_status: "Active",
    available_for_requisition: 1,
    permanent_driver_id: driver.id,
  });
  const res = await put(tic, `/trips/${tripId}/allocation`, { vehicleId: vehicle.id });
  expect(res.status).toBe(200);
  return vehicle;
}

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("approve", () => {
  it("approves every trip: the requisition becomes Approved and the applicant is told", async () => {
    const { ta, applicant, id, tripIds } = await forwardedRequisition(2);
    await db("notifications").delete();

    const first = await post(ta, `/trips/${tripIds[0]}/approve`);
    expect(first.status).toBe(200);
    expect(first.body.status).toBe("Partially Approved");
    const second = await post(ta, `/trips/${tripIds[1]}/approve`);
    expect(second.body.status).toBe("Approved");
    expect(second.body.trips.map((t: { status: string }) => t.status)).toEqual([
      "Approved",
      "Approved",
    ]);

    const rows = await notes();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      recipient_user_id: applicant.id,
      type: "Trip Approved",
      message: "One of your trips was approved.",
      link_id: id,
    });
    expect(await db("audit_logs").where({ action: "trip.approved" })).toHaveLength(2);
    expect((await post(ta, `/trips/${tripIds[0]}/approve`)).status).toBe(409); // already decided
  });

  it("is for the Transport Administrator only, and only after the In-Charge forwarded it", async () => {
    const { tic, ta, applicant, tripIds } = await forwardedRequisition();
    for (const user of [tic, applicant, await createStaff("SuperAdmin")]) {
      expect((await post(user, `/trips/${tripIds[0]}/approve`)).status).toBe(403);
      expect((await post(user, `/trips/${tripIds[0]}/reset-decision`)).status).toBe(403);
    }
    expect((await post(ta, "/trips/not-a-uuid/approve")).status).toBe(422);
    expect((await post(ta, `/trips/${randomUUID()}/approve`)).status).toBe(404);

    // a requisition still with the In-Charge cannot be decided
    const fresh = (await post(applicant, "/requisitions", submitBody())).body;
    expect((await post(ta, `/trips/${fresh.trips[0].id}/approve`)).status).toBe(409);
  });

  it("is blocked with VEHICLE_NOT_ELIGIBLE when the vehicle became unavailable after allocation", async () => {
    const { ta, tripIds, vehicles } = await forwardedRequisition();
    await db("vehicles").where({ id: vehicles[0]!.id }).update({ available_for_requisition: 0 });
    const res = await post(ta, `/trips/${tripIds[0]}/approve`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("VEHICLE_NOT_ELIGIBLE");
    expect(res.body.error.details.blockers).toHaveLength(1);
    expect((await tripRow(tripIds[0]!)).status).toBe("Pending");
  });
});

describe("reject", () => {
  it("rejects one trip, releases its allocation, and the mixed result leaves the Administrator queue", async () => {
    const { ta, applicant, id, tripIds } = await forwardedRequisition(2);
    await db("notifications").delete();
    const queue = async () => {
      const res = await request(app).get(`${BASE}/admin/requisitions?tab=queue`).set(bearer(ta));
      return res.body.data.map((r: { id: string }) => r.id);
    };

    // reason is required and must be valid
    expect((await post(ta, `/trips/${tripIds[1]}/reject`, {})).status).toBe(422);
    expect((await post(ta, `/trips/${tripIds[1]}/reject`, { reason: "Because" })).status).toBe(422);

    await post(ta, `/trips/${tripIds[0]}/approve`);
    expect(await queue()).toEqual([id]); // Partially Approved with a Pending trip: still in

    const res = await post(ta, `/trips/${tripIds[1]}/reject`, {
      reason: "Schedule conflict",
      remarks: "Exam week",
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("Partially Approved");
    expect(res.body.trips[1]).toMatchObject({
      status: "Rejected",
      rejectionReason: "Schedule conflict",
      rejectionRemarks: "Exam week",
    });
    expect(await queue()).toEqual([]); // nothing Pending any more: out of the queue

    expect(await db("allocations").where({ trip_id: tripIds[1] })).toHaveLength(0);
    expect(await db("allocations").where({ trip_id: tripIds[0] })).toHaveLength(1);
    const events = await db("allocation_history").where({ trip_id: tripIds[1] }).orderBy("id");
    expect(events.map((e) => e.event)).toEqual(["assigned", "released_on_reject"]);
    const rejected = (await notes()).find((n) => n.type === "Trip Rejected");
    expect(rejected).toMatchObject({
      recipient_user_id: applicant.id,
      message: "One of your trips was rejected — Schedule conflict: Exam week.",
    });

    // a finished requisition cannot be sent back
    const sendBack = await post(ta, `/requisitions/${id}/send-back-to-in-charge`, { remarks: "x" });
    expect(sendBack.status).toBe(409);
  });

  it("rejecting every trip makes the requisition Rejected", async () => {
    const { ta, tripIds } = await forwardedRequisition();
    const res = await post(ta, `/trips/${tripIds[0]}/reject`, { reason: "Other" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("Rejected");
  });
});

describe("reset-decision", () => {
  it("returns an approved trip to Pending, keeps its allocation and tells nobody", async () => {
    const { ta, id, tripIds } = await forwardedRequisition(2);
    await post(ta, `/trips/${tripIds[0]}/approve`);
    await db("notifications").delete();

    const res = await post(ta, `/trips/${tripIds[0]}/reset-decision`);
    expect(res.status).toBe(200);
    expect(res.body.trips[0].status).toBe("Pending");
    expect(await db("allocations").where({ requisition_id: id })).toHaveLength(2);
    expect(await notes()).toHaveLength(0);
    // a Pending trip cannot be reset
    expect((await post(ta, `/trips/${tripIds[0]}/reset-decision`)).status).toBe(409);
  });
});

describe("send-back-to-in-charge", () => {
  it("needs remarks, then releases every allocation, resets the trips and tells the In-Charge", async () => {
    const { tic, ta, id, tripIds } = await forwardedRequisition(2);
    await post(ta, `/trips/${tripIds[0]}/approve`);
    await db("notifications").delete();

    for (const body of [{}, { remarks: "   " }]) {
      const bad = await post(ta, `/requisitions/${id}/send-back-to-in-charge`, body);
      expect(bad.status).toBe(422);
      expect(bad.body.error.details[0].path).toBe("remarks");
    }
    const res = await post(ta, `/requisitions/${id}/send-back-to-in-charge`, {
      remarks: " Change the vehicle ",
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("Pending on Transport Office");
    expect(res.body.transportOfficeRemarks).toBe("Change the vehicle");
    expect(res.body.trips.map((t: { status: string }) => t.status)).toEqual(["Pending", "Pending"]);
    expect(await db("allocations").where({ requisition_id: id })).toHaveLength(0);
    const released = await db("allocation_history").where({ event: "released_on_send_back" });
    expect(released).toHaveLength(2);

    const rows = await notes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: tic.id,
      type: "Sent Back to Transport In Charge",
      message: "Transport Administrator sent this requisition back: Change the vehicle",
    });

    // the In-Charge starts again; forwarding a second time still notifies the Administrator
    for (const tripId of tripIds) await allocate(tic, tripId);
    expect((await post(tic, `/requisitions/${id}/forward`)).status).toBe(200);
    const forwarded = (await notes()).filter((n) => n.type === "Forwarded to Administrator");
    expect(forwarded.map((n) => n.recipient_user_id)).toEqual([ta.id]);
    expect((await requisitionRow(id)).transport_office_remarks).toBeNull();

    // allowed again from the Administrator's queue, never by the In-Charge
    const again = (user: Row) =>
      post(user, `/requisitions/${id}/send-back-to-in-charge`, { remarks: "x" });
    expect((await again(tic)).status).toBe(403);
    expect((await again(ta)).status).toBe(200);
    expect((await again(ta)).status).toBe(409);
  });
});
