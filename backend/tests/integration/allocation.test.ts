import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { getWeekdayFromDate } from "../../src/domain/schedule.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import {
  createDriver,
  createOffDay,
  createScheduleEntry,
  createVehicle,
} from "../helpers/factories.js";
import {
  FUTURE_DATE,
  createOnboardedUser,
  createStaff,
  personalTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();
const WEEKDAY = getWeekdayFromDate(FUTURE_DATE);

type Row = Record<string, unknown>;

/** A submitted Personal requisition (status "Pending on Transport Office") and its one trip. */
async function newRequisition(tripOverrides: Row = {}) {
  const applicant = await createOnboardedUser("Teacher");
  const res = await request(app)
    .post(`${BASE}/requisitions`)
    .set(bearer(applicant))
    .send(submitBody({ trips: [personalTrip(tripOverrides)] }));
  expect(res.status).toBe(201);
  return {
    applicant,
    requisitionId: res.body.id as string,
    tripId: res.body.trips[0].id as string,
  };
}

/** An Active vehicle with an Active permanent driver. */
async function newVehicle(overrides: Row = {}) {
  const driver = await createDriver();
  const vehicle = await createVehicle({
    category: "Microbus",
    operational_status: "Active",
    available_for_requisition: 1,
    permanent_driver_id: driver.id,
    ...overrides,
  });
  return { vehicle, driver };
}

const assign = (user: Row, tripId: string, body: object) =>
  request(app).put(`${BASE}/trips/${tripId}/allocation`).set(bearer(user)).send(body);
const unassign = (user: Row, tripId: string) =>
  request(app).delete(`${BASE}/trips/${tripId}/allocation`).set(bearer(user));
const options = (user: Row, tripId: string) =>
  request(app).get(`${BASE}/trips/${tripId}/vehicle-options`).set(bearer(user));
const allocations = (tripId: string) => db("allocations").where({ trip_id: tripId });
const history = (tripId: string) =>
  db("allocation_history").where({ trip_id: tripId }).orderBy("id");

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("PUT /trips/:tripId/allocation", () => {
  it("assigns a vehicle, defaults the driver, copies the trip's times and records history", async () => {
    const tic = await createStaff("TransportInCharge");
    const { requisitionId, tripId, applicant } = await newRequisition();
    const { vehicle, driver } = await newVehicle();

    const res = await assign(tic, tripId, { vehicleId: vehicle.id });
    expect(res.status).toBe(200);
    expect(res.body.warnings).toEqual([]);
    expect(res.body.requisition.status).toBe("Pending on Transport Office");
    expect(res.body.requisition.trips[0].allocation).toMatchObject({
      vehicleId: vehicle.id,
      driverId: driver.id,
      driverName: driver.name,
    });

    const [row] = await allocations(tripId);
    expect(row).toMatchObject({
      requisition_id: requisitionId,
      vehicle_id: vehicle.id,
      driver_id: driver.id,
      alloc_date: FUTURE_DATE,
      start_time: "09:00:00",
      end_time: "11:00:00",
      allocated_by: tic.id,
    });
    expect((await history(tripId)).map((h) => h.event)).toEqual(["assigned"]);
    expect(await db("audit_logs").where({ action: "allocation.assigned" })).toHaveLength(1);

    // the applicant does not see it until the trip is approved
    const own = await request(app)
      .get(`${BASE}/requisitions/${requisitionId}`)
      .set(bearer(applicant));
    expect(own.body.trips[0].allocation).toBeUndefined();
  });

  it("uses an explicit active driver when one is sent", async () => {
    const tic = await createStaff("TransportInCharge");
    const { tripId } = await newRequisition();
    const { vehicle } = await newVehicle();
    const other = await createDriver();
    const res = await assign(tic, tripId, { vehicleId: vehicle.id, driverId: other.id });
    expect(res.status).toBe(200);
    expect((await allocations(tripId))[0]!.driver_id).toBe(other.id);
  });

  it("rejects an unknown or inactive driver and an unknown vehicle with 422", async () => {
    const tic = await createStaff("TransportInCharge");
    const { tripId } = await newRequisition();
    const { vehicle } = await newVehicle();
    const inactive = await createDriver({ status: "Inactive" });
    const unknownDriver = await assign(tic, tripId, {
      vehicleId: vehicle.id,
      driverId: randomUUID(),
    });
    expect(unknownDriver.status).toBe(422);
    expect(unknownDriver.body.error.details[0].path).toBe("driverId");
    expect(
      (await assign(tic, tripId, { vehicleId: vehicle.id, driverId: inactive.id })).status,
    ).toBe(422);
    const unknownVehicle = await assign(tic, tripId, { vehicleId: randomUUID() });
    expect(unknownVehicle.status).toBe(422);
    expect(unknownVehicle.body.error.details[0].path).toBe("vehicleId");
    expect(await allocations(tripId)).toHaveLength(0);
  });

  describe("blockers answer 409 VEHICLE_NOT_ELIGIBLE and save nothing", () => {
    const cases: [string, () => Promise<{ vehicleId: string }>, RegExp][] = [
      [
        "not Active",
        async () => ({
          vehicleId: (await newVehicle({ operational_status: "Under Maintenance" })).vehicle
            .id as string,
        }),
        /Under Maintenance/,
      ],
      [
        "not available for requisition",
        async () => ({
          vehicleId: (await newVehicle({ available_for_requisition: 0 })).vehicle.id as string,
        }),
        /not available for requisition/,
      ],
      [
        "no permanent driver",
        async () => ({
          vehicleId: (await newVehicle({ permanent_driver_id: null })).vehicle.id as string,
        }),
        /No permanent driver/,
      ],
      [
        "one-time off-day",
        async () => {
          const { vehicle } = await newVehicle();
          await createOffDay(vehicle.id as string, { type: "One-time", off_date: FUTURE_DATE });
          return { vehicleId: vehicle.id as string };
        },
        /off-day on this date/,
      ],
      [
        "recurring off-day",
        async () => {
          const { vehicle } = await newVehicle();
          await createOffDay(vehicle.id as string, {
            type: "Recurring",
            off_date: null,
            weekday: WEEKDAY,
          });
          return { vehicleId: vehicle.id as string };
        },
        /recurring off-day/,
      ],
      [
        "student transport not free yet",
        async () => {
          const { vehicle } = await newVehicle();
          await createScheduleEntry(vehicle.id as string, { [WEEKDAY]: "09:30" });
          return { vehicleId: vehicle.id as string };
        },
        /student transport.*not free yet/,
      ],
    ];

    it.each(cases)("%s", async (_name, make, text) => {
      const tic = await createStaff("TransportInCharge");
      const { tripId } = await newRequisition();
      const body = await make();
      const res = await assign(tic, tripId, body);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("VEHICLE_NOT_ELIGIBLE");
      expect(res.body.error.details.blockers.join(" ")).toMatch(text);
      expect(await allocations(tripId)).toHaveLength(0);
      expect(await history(tripId)).toHaveLength(0);
    });

    it("an overlapping allocation of the same vehicle", async () => {
      const tic = await createStaff("TransportInCharge");
      const first = await newRequisition();
      const second = await newRequisition({ startTime: "10:00", endTime: "12:00" });
      const { vehicle } = await newVehicle();
      expect((await assign(tic, first.tripId, { vehicleId: vehicle.id })).status).toBe(200);
      const res = await assign(tic, second.tripId, { vehicleId: vehicle.id });
      expect(res.status).toBe(409);
      expect(res.body.error.details.blockers.join(" ")).toMatch(/overlapping time/);
      expect(await allocations(second.tripId)).toHaveLength(0);
    });
  });

  it("allows back-to-back trips and the same time on another date or vehicle", async () => {
    const tic = await createStaff("TransportInCharge");
    const first = await newRequisition({ startTime: "09:00", endTime: "11:00" });
    const next = await newRequisition({ startTime: "11:00", endTime: "13:00" });
    const otherDay = await newRequisition({ date: "2031-03-05" });
    const { vehicle } = await newVehicle();
    for (const trip of [first, next, otherDay]) {
      expect((await assign(tic, trip.tripId, { vehicleId: vehicle.id })).status).toBe(200);
    }
  });

  it("reassigns: its own allocation does not block it, and history says 'reassigned'", async () => {
    const tic = await createStaff("TransportInCharge");
    const { tripId } = await newRequisition();
    const { vehicle: a } = await newVehicle();
    const { vehicle: b } = await newVehicle();

    expect((await assign(tic, tripId, { vehicleId: a.id })).status).toBe(200);
    expect((await assign(tic, tripId, { vehicleId: a.id })).status).toBe(200); // same again: no-op
    expect(await history(tripId)).toHaveLength(1);

    expect((await assign(tic, tripId, { vehicleId: b.id })).status).toBe(200);
    expect(await allocations(tripId)).toHaveLength(1);
    expect((await allocations(tripId))[0]!.vehicle_id).toBe(b.id);
    expect((await history(tripId)).map((h) => h.event)).toEqual(["assigned", "reassigned"]);
  });

  it("a category mismatch is only a warning", async () => {
    const tic = await createStaff("TransportInCharge");
    const { tripId } = await newRequisition({ vehicleCategory: "Jeep" });
    const { vehicle } = await newVehicle({ category: "Microbus" });
    const res = await assign(tic, tripId, { vehicleId: vehicle.id });
    expect(res.status).toBe(200);
    expect(res.body.warnings).toEqual(["Category mismatch — requisition asked for Jeep"]);
  });

  it("two simultaneous requests for one vehicle and overlapping times: one 200, one 409", async () => {
    const tic = await createStaff("TransportInCharge");
    const other = await createStaff("TransportInCharge");
    for (let round = 0; round < 5; round++) {
      const first = await newRequisition({ date: `2031-04-0${round + 1}` });
      const second = await newRequisition({
        date: `2031-04-0${round + 1}`,
        startTime: "10:00",
        endTime: "12:00",
      });
      const { vehicle } = await newVehicle();
      const results = await Promise.all([
        assign(tic, first.tripId, { vehicleId: vehicle.id }),
        assign(other, second.tripId, { vehicleId: vehicle.id }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await db("allocations").where({ vehicle_id: vehicle.id })).toHaveLength(1);
    }
  });

  it("is closed to other roles (403) and needs a login (401)", async () => {
    const { tripId, applicant } = await newRequisition();
    const { vehicle } = await newVehicle();
    for (const user of [
      applicant,
      await createStaff("TransportAdministrator"),
      await createStaff("SuperAdmin"),
    ]) {
      expect((await assign(user, tripId, { vehicleId: vehicle.id })).status).toBe(403);
    }
    expect(
      (await request(app).put(`${BASE}/trips/${tripId}/allocation`).send({ vehicleId: vehicle.id }))
        .status,
    ).toBe(401);
  });

  it("works only in the In-Charge queue, on a trip that is not rejected", async () => {
    const tic = await createStaff("TransportInCharge");
    const { requisitionId, tripId } = await newRequisition();
    const { vehicle } = await newVehicle();

    await db("requisitions")
      .where({ id: requisitionId })
      .update({ status: "Pending Administrator" });
    const wrongStatus = await assign(tic, tripId, { vehicleId: vehicle.id });
    expect(wrongStatus.status).toBe(409);
    expect(wrongStatus.body.error.code).toBe("INVALID_STATE");

    await db("requisitions").where({ id: requisitionId }).update({ status: "Recommended" });
    await db("trips").where({ id: tripId }).update({ status: "Rejected" });
    expect((await assign(tic, tripId, { vehicleId: vehicle.id })).status).toBe(409);
    expect(await allocations(tripId)).toHaveLength(0);
  });

  it("hides drafts and unknown trips (404) and checks the ids (422)", async () => {
    const tic = await createStaff("TransportInCharge");
    const { requisitionId, tripId } = await newRequisition();
    const { vehicle } = await newVehicle();
    await db("requisitions").where({ id: requisitionId }).update({ status: "Draft" });
    expect((await assign(tic, tripId, { vehicleId: vehicle.id })).status).toBe(404);
    expect((await assign(tic, randomUUID(), { vehicleId: vehicle.id })).status).toBe(404);
    expect((await assign(tic, "not-a-uuid", { vehicleId: vehicle.id })).status).toBe(422);
    expect((await assign(tic, tripId, { vehicleId: vehicle.id, status: "x" })).status).toBe(422);
  });
});

describe("DELETE /trips/:tripId/allocation", () => {
  it("removes the allocation and records history; a second call is 404", async () => {
    const tic = await createStaff("TransportInCharge");
    const { tripId } = await newRequisition();
    const { vehicle } = await newVehicle();
    await assign(tic, tripId, { vehicleId: vehicle.id });

    expect((await unassign(tic, tripId)).status).toBe(204);
    expect(await allocations(tripId)).toHaveLength(0);
    expect((await history(tripId)).map((h) => h.event)).toEqual(["assigned", "removed"]);
    expect(await db("audit_logs").where({ action: "allocation.removed" })).toHaveLength(1);
    expect((await unassign(tic, tripId)).status).toBe(404);
  });

  it("works only in the In-Charge queue and only for the In-Charge", async () => {
    const tic = await createStaff("TransportInCharge");
    const { requisitionId, tripId } = await newRequisition();
    const { vehicle } = await newVehicle();
    await assign(tic, tripId, { vehicleId: vehicle.id });
    expect((await unassign(await createStaff("TransportAdministrator"), tripId)).status).toBe(403);
    await db("requisitions")
      .where({ id: requisitionId })
      .update({ status: "Pending Administrator" });
    expect((await unassign(tic, tripId)).status).toBe(409);
    expect(await allocations(tripId)).toHaveLength(1);
  });
});

describe("GET /trips/:tripId/vehicle-options", () => {
  it("lists every vehicle, eligible ones first, with blockers and warnings", async () => {
    const tic = await createStaff("TransportInCharge");
    const { tripId } = await newRequisition({ vehicleCategory: "Jeep" });
    const { vehicle: broken } = await newVehicle({
      registration_number: "AAA-BROKEN",
      operational_status: "Out-of-Service",
    });
    const { vehicle: good } = await newVehicle({ registration_number: "ZZZ-GOOD" });

    const res = await options(tic, tripId);
    expect(res.status).toBe(200);
    expect(res.body.data.map((o: { vehicle: { id: string } }) => o.vehicle.id)).toEqual([
      good.id,
      broken.id,
    ]);
    expect(res.body.data[0]).toMatchObject({ eligible: true, blockers: [] });
    expect(res.body.data[0].warnings).toHaveLength(1);
    expect(res.body.data[0].vehicle.permanentDriver).toBeDefined();
    expect(res.body.data[1]).toMatchObject({ eligible: false });
  });

  it("does not count the trip's own allocation against its vehicle", async () => {
    const tic = await createStaff("TransportInCharge");
    const { tripId } = await newRequisition();
    const { vehicle } = await newVehicle();
    await assign(tic, tripId, { vehicleId: vehicle.id });
    const res = await options(tic, tripId);
    expect(res.body.data[0]).toMatchObject({ eligible: true });

    const other = await newRequisition({ startTime: "10:00", endTime: "11:00" });
    const blocked = await options(tic, other.tripId);
    expect(blocked.body.data[0]).toMatchObject({ eligible: false });
  });

  it("is only for the In-Charge, and hides drafts", async () => {
    const tic = await createStaff("TransportInCharge");
    const { requisitionId, tripId, applicant } = await newRequisition();
    expect((await options(applicant, tripId)).status).toBe(403);
    expect((await options(await createStaff("TransportAdministrator"), tripId)).status).toBe(403);
    await db("requisitions").where({ id: requisitionId }).update({ status: "Draft" });
    expect((await options(tic, tripId)).status).toBe(404);
  });
});
