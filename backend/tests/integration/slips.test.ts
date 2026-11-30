import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createVehicle } from "../helpers/factories.js";
import { createHead, createOnboardedUser, createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";
import { approvedRequisition, forwardedRequisition, post } from "../helpers/workflow.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const get = (user: Row, path: string) => request(app).get(`${BASE}${path}`).set(bearer(user));
const dutyData = (user: Row, id: string, driverId: string) =>
  get(user, `/requisitions/${id}/duty-slips/${driverId}/data`);
const generate = (user: Row, id: string, driverId: string) =>
  post(user, `/requisitions/${id}/duty-slips`, { driverId });
const slipCount = () => db("duty_slips").count({ n: "*" }).first();

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("driver slip download (GET .../duty-slips/:driverId/data)", () => {
  it("is 409 before approval; after approval the In-Charge gets data and no record is created", async () => {
    const forwarded = await forwardedRequisition();
    const { tic, ta, id, tripIds } = forwarded;
    const driverId = forwarded.vehicles[0]!.permanent_driver_id as string;
    expect((await dutyData(tic, id, driverId)).status).toBe(409);

    await post(ta, `/trips/${tripIds[0]}/approve`);
    const res = await dutyData(tic, id, driverId);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      slipId: null,
      applicationNo: id,
      status: "Active",
      driver: { id: driverId },
    });
    expect(res.body.trips).toHaveLength(1);
    expect(res.body.trips[0]).toMatchObject({
      tripId: tripIds[0],
      reportingLocation: "Campus",
      reportingTime: "09:00",
      vehicle: { registrationNumber: forwarded.vehicles[0]!.registration_number },
    });
    expect((await dutyData(ta, id, driverId)).status).toBe(200);
    expect(Number((await slipCount())!.n)).toBe(0); // nothing recorded, nothing superseded

    expect((await dutyData(tic, id, randomUUID())).status).toBe(404); // no trips for this driver
  });

  it("is closed to applicants, Department Heads and the Super Admin (403)", async () => {
    const { applicant, id, vehicles } = await approvedRequisition();
    const driverId = vehicles[0]!.permanent_driver_id as string;
    const head = await createHead({ department: "Computer Science and Engineering" });
    for (const user of [applicant, head, await createStaff("SuperAdmin")]) {
      expect((await dutyData(user, id, driverId)).status).toBe(403);
    }
  });
});

describe("duty slip generation (Administrator)", () => {
  it("snapshots the trips, and regenerating supersedes the previous slip", async () => {
    const { tic, ta, id, vehicles } = await approvedRequisition();
    const driverId = vehicles[0]!.permanent_driver_id as string;

    const first = await generate(ta, id, driverId);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ status: "Active", applicationNo: id });
    const second = await generate(ta, id, driverId);
    expect(second.status).toBe(201);

    const rows = await db("duty_slips").orderBy("generated_at");
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === first.body.slipId)!.superseded_by_id).toBe(second.body.slipId);
    expect(rows.find((r) => r.id === second.body.slipId)!.superseded_by_id).toBeNull();
    expect(await db("audit_logs").where({ action: "slip.duty_regenerated" })).toHaveLength(1);

    const list = await get(tic, `/requisitions/${id}/duty-slips`);
    expect(list.status).toBe(200);
    const [entry] = list.body.data;
    expect(entry.driverId).toBe(driverId);
    expect(entry.eligibleTrips).toHaveLength(1);
    expect(entry.slips.map((s: { id: string }) => s.id)).toEqual([
      second.body.slipId,
      first.body.slipId,
    ]);
    expect(entry.slips.map((s: { superseded: boolean }) => s.superseded)).toEqual([false, true]);
    expect(entry.slips[0].stale).toBe(false);
  });

  it("keeps the old values after the vehicle is edited, and flags a changed vehicle as stale", async () => {
    const { tic, ta, id, vehicles } = await approvedRequisition();
    const driverId = vehicles[0]!.permanent_driver_id as string;
    const oldRegistration = vehicles[0]!.registration_number as string;
    await generate(ta, id, driverId);

    await db("vehicles")
      .where({ id: vehicles[0]!.id })
      .update({ registration_number: "NEW-REG-1" });
    const afterEdit = await get(tic, `/requisitions/${id}/duty-slips`);
    const [current] = afterEdit.body.data[0].slips;
    expect(current.trips[0].vehicle.registrationNumber).toBe(oldRegistration);
    expect(current.stale).toBe(false); // same vehicle, only renamed
    // the download shows the current data, the stored slip the old one
    expect((await dutyData(tic, id, driverId)).body.trips[0].vehicle.registrationNumber).toBe(
      "NEW-REG-1",
    );

    const other = await createVehicle({ category: "Microbus" });
    await db("allocations").where({ requisition_id: id }).update({ vehicle_id: other.id });
    const stale = await get(tic, `/requisitions/${id}/duty-slips`);
    expect(stale.body.data[0].slips[0].stale).toBe(true);
  });

  it("is for the Administrator only, needs an approved trip, and needs a driver with trips", async () => {
    const forwarded = await forwardedRequisition();
    const { tic, ta, id, tripIds } = forwarded;
    const driverId = forwarded.vehicles[0]!.permanent_driver_id as string;
    expect((await generate(ta, id, driverId)).status).toBe(409); // not approved yet

    await post(ta, `/trips/${tripIds[0]}/approve`);
    expect((await generate(tic, id, driverId)).status).toBe(403);
    expect((await generate(ta, id, randomUUID())).status).toBe(404);
    expect((await generate(ta, id, "nope")).status).toBe(422);
    expect(Number((await slipCount())!.n)).toBe(0);
  });
});

describe("confirmation slip", () => {
  it("is 409 before approval and 404 for another applicant", async () => {
    const { applicant, id } = await forwardedRequisition();
    expect((await get(applicant, `/requisitions/${id}/confirmation-slip`)).status).toBe(409);
    const stranger = await createOnboardedUser("Teacher");
    expect((await get(stranger, `/requisitions/${id}/confirmation-slip`)).status).toBe(404);
  });

  it("gives the owner and the Administrator the data and records every download", async () => {
    const { tic, ta, applicant, id, vehicles } = await approvedRequisition();
    const owner = await get(applicant, `/requisitions/${id}/confirmation-slip`);
    expect(owner.status).toBe(200);
    expect(owner.body).toMatchObject({
      applicationNo: id,
      requester: { name: applicant.full_name, contact: "01711111111" },
      requisition: { id, status: "Approved" },
    });
    expect(owner.body.signatureUrl).toBe(`${BASE}/files/${applicant.signature_file_id}`);
    expect(owner.body.trips[0]).toMatchObject({
      status: "Approved",
      vehicle: { registrationNumber: vehicles[0]!.registration_number },
    });
    expect((await get(ta, `/requisitions/${id}/confirmation-slip`)).status).toBe(200);
    expect(await db("confirmation_slips").where({ requisition_id: id })).toHaveLength(2);

    expect((await get(tic, `/requisitions/${id}/confirmation-slip`)).status).toBe(403);
    const superAdmin = await createStaff("SuperAdmin");
    expect((await get(superAdmin, `/requisitions/${id}/confirmation-slip`)).status).toBe(403);
  });
});
