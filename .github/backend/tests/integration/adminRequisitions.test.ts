import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createAllocation, createDriver, createVehicle } from "../helpers/factories.js";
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

const list = (user: Row, query = "") =>
  request(app).get(`${BASE}/admin/requisitions${query}`).set(bearer(user));
const ids = (res: request.Response): string[] => res.body.data.map((r: { id: string }) => r.id);

/** Creates a requisition through the API, then forces its status (and trips) for the test. */
async function make(status: string, body: Row = {}, tripStatuses?: string[]) {
  const applicant = await createOnboardedUser("Teacher");
  const res = await request(app)
    .post(`${BASE}/requisitions`)
    .set(bearer(applicant))
    .send(body.mode === "draft" ? body : submitBody(body));
  expect(res.status).toBe(201);
  await db("requisitions").where({ id: res.body.id }).update({ status });
  if (tripStatuses) {
    const trips = await db("trips").where({ requisition_id: res.body.id }).orderBy("position");
    for (const [i, trip] of trips.entries()) {
      await db("trips").where({ id: trip.id }).update({ status: tripStatuses[i] });
    }
  }
  return { id: res.body.id as string, applicant };
}

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("GET /admin/requisitions", () => {
  it("shows each role its own queue, oldest first, and never a draft", async () => {
    const tic = await createStaff("TransportInCharge");
    const ta = await createStaff("TransportAdministrator");
    const superAdmin = await createStaff("SuperAdmin");

    const draft = await make("Draft", { mode: "draft", requisitionType: "Personal" });
    const pending = await make("Pending Recommendation");
    const recommended = await make("Recommended");
    const toOffice = await make("Pending on Transport Office");
    const pendingAdmin = await make("Pending Administrator");
    const partialOpen = await make(
      "Partially Approved",
      {
        requisitionType: "Club",
        trips: [officialTrip(), officialTrip({ startTime: "13:00", endTime: "14:00" })],
      },
      ["Approved", "Pending"],
    );
    const partialDone = await make(
      "Partially Approved",
      {
        requisitionType: "Club",
        trips: [officialTrip(), officialTrip({ startTime: "13:00", endTime: "14:00" })],
      },
      ["Approved", "Rejected"],
    );
    await make("Approved");

    expect(ids(await list(tic))).toEqual([recommended.id, toOffice.id]);
    expect(ids(await list(ta))).toEqual([pendingAdmin.id, partialOpen.id]);
    expect(ids(await list(superAdmin))).toEqual([
      recommended.id,
      toOffice.id,
      pendingAdmin.id,
      partialOpen.id,
    ]);

    const all = ids(await list(tic, "?tab=all&pageSize=100"));
    expect(all).not.toContain(draft.id);
    expect(all).toContain(pending.id);
    expect(all).toContain(partialDone.id);
    expect(ids(await list(tic, `?tab=all&status=Draft`))).toEqual([]);
  });

  it("has an approved tab and a rejected tab, newest first", async () => {
    const tic = await createStaff("TransportInCharge");
    const a = await make("Approved");
    const b = await make("Completed");
    const c = await make("Ready for Accounts");
    const r = await make("Rejected");
    await make("Recommended");
    expect(ids(await list(tic, "?tab=approved"))).toEqual([c.id, b.id, a.id]);
    expect(ids(await list(tic, "?tab=rejected"))).toEqual([r.id]);
  });

  it("filters by type, status, start date and search text", async () => {
    const tic = await createStaff("TransportInCharge");
    const personal = await make("Recommended", { purpose: "Visit the 100%-bank" });
    const club = await make("Pending on Transport Office", {
      requisitionType: "Club",
      trips: [officialTrip({ date: "2031-06-01" })],
    });
    expect(ids(await list(tic, "?type=Club"))).toEqual([club.id]);
    expect(ids(await list(tic, "?status=Recommended"))).toEqual([personal.id]);
    expect(ids(await list(tic, "?from=2031-05-01"))).toEqual([club.id]);
    expect(ids(await list(tic, "?to=2031-05-01"))).toEqual([personal.id]);
    expect(ids(await list(tic, "?q=100%25-bank"))).toEqual([personal.id]);
    expect(ids(await list(tic, "?q=%25"))).toEqual([personal.id]);
    expect(ids(await list(tic, `?q=${club.id}`))).toEqual([club.id]);
    expect(ids(await list(tic, "?q=nothing-matches"))).toEqual([]);
  });

  it("pages the result and reports the total", async () => {
    const tic = await createStaff("TransportInCharge");
    const made = [];
    for (let i = 0; i < 5; i++) made.push(await make("Recommended"));
    const first = await list(tic, "?page=1&pageSize=2");
    const third = await list(tic, "?page=3&pageSize=2");
    expect(ids(first)).toEqual(made.slice(0, 2).map((m) => m.id));
    expect(ids(third)).toEqual([made[4]!.id]);
    expect(first.body.meta).toEqual({ page: 1, pageSize: 2, total: 5 });
  });

  it("includes trips, allocations (with vehicle and driver) and the mileage status", async () => {
    const tic = await createStaff("TransportInCharge");
    const { id } = await make("Recommended");
    const driver = await createDriver();
    const vehicle = await createVehicle({ permanent_driver_id: driver.id });
    const trip = await db("trips").where({ requisition_id: id }).first();
    await createAllocation(
      {
        requisitionId: id,
        tripId: trip.id,
        vehicleId: vehicle.id as string,
        allocatedBy: tic.id as string,
      },
      { driver_id: driver.id },
    );
    const [item] = (await list(tic)).body.data;
    expect(item.trips[0].allocation).toMatchObject({
      vehicleId: vehicle.id,
      driverName: driver.name,
    });
    expect(item.mileageStatus).toBeDefined();
  });

  it("rejects bad queries (422) and other roles (403/401)", async () => {
    const tic = await createStaff("TransportInCharge");
    for (const query of [
      "?tab=nope",
      "?pageSize=101",
      "?from=2031-02-30",
      "?from=2031-05-02&to=2031-05-01",
      "?x=1",
    ]) {
      expect((await list(tic, query)).status).toBe(422);
    }
    const applicant = await createOnboardedUser();
    const head = await createStaff("DepartmentHead");
    expect((await list(applicant)).status).toBe(403);
    expect((await list(head)).status).toBe(403);
    expect((await request(app).get(`${BASE}/admin/requisitions`)).status).toBe(401);
  });
});

describe("GET /admin/requisitions/:id", () => {
  it("returns the requisition with allocations, mileage entries and slip history", async () => {
    const tic = await createStaff("TransportInCharge");
    const ta = await createStaff("TransportAdministrator");
    const { id } = await make("Approved", { requisitionType: "Personal" }, ["Completed"]);
    const trip = await db("trips").where({ requisition_id: id }).first();
    const vehicle = await createVehicle();
    await createAllocation({
      requisitionId: id,
      tripId: trip.id,
      vehicleId: vehicle.id as string,
      allocatedBy: tic.id as string,
    });
    await db("mileage_entries").insert({
      id: randomUUID(),
      requisition_id: id,
      trip_id: trip.id,
      distance_km: "12.50",
      recorded_by: tic.id,
      recorded_at: new Date(),
    });
    await db("confirmation_slips").insert({
      id: randomUUID(),
      requisition_id: id,
      generated_by: ta.id,
      generated_at: new Date(),
      snapshot: "{}",
    });
    const slipId = randomUUID();
    await db("duty_slips").insert({
      id: slipId,
      requisition_id: id,
      driver_name: "Driver One",
      driver_designation: "Driver",
      generated_by: ta.id,
      generated_at: new Date(),
    });

    const res = await request(app).get(`${BASE}/admin/requisitions/${id}`).set(bearer(ta));
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(id);
    expect(res.body.trips[0].allocation.vehicleId).toBe(vehicle.id);
    expect(res.body.mileageEntries).toEqual([
      { tripId: trip.id, distanceKm: 12.5, recordedAt: expect.stringMatching(/Z$/) },
    ]);
    expect(res.body.slips.confirmationSlips).toHaveLength(1);
    expect(res.body.slips.dutySlips[0]).toMatchObject({
      id: slipId,
      driverName: "Driver One",
      superseded: false,
    });
  });

  it("hides drafts and unknown numbers (404) and is closed to applicants (403)", async () => {
    const tic = await createStaff("TransportInCharge");
    const draft = await make("Draft", { mode: "draft", requisitionType: "Personal" });
    expect(
      (await request(app).get(`${BASE}/admin/requisitions/${draft.id}`).set(bearer(tic))).status,
    ).toBe(404);
    expect(
      (await request(app).get(`${BASE}/admin/requisitions/TRS-2031-999`).set(bearer(tic))).status,
    ).toBe(404);
    expect((await request(app).get(`${BASE}/admin/requisitions/bad`).set(bearer(tic))).status).toBe(
      422,
    );
    const submitted = await make("Recommended");
    expect(
      (
        await request(app)
          .get(`${BASE}/admin/requisitions/${submitted.id}`)
          .set(bearer(submitted.applicant))
      ).status,
    ).toBe(403);
  });
});
