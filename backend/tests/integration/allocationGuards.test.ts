import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { getWeekdayFromDate } from "../../src/domain/schedule.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDriver, createVehicle } from "../helpers/factories.js";
import {
  FUTURE_DATE,
  createOnboardedUser,
  createStaff,
  officialTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";
import { forwardedRequisition, post, put } from "../helpers/workflow.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const patchVehicle = (user: Row, id: unknown, body: object) =>
  request(app).patch(`${BASE}/vehicles/${id}`).set(bearer(user)).send(body);
const patchOffDay = (user: Row, id: string, body: object) =>
  request(app).patch(`${BASE}/off-days/${id}`).set(bearer(user)).send(body);
const putSchedule = (user: Row, vehicleId: unknown, schedule: object) =>
  put(user, `/transport-schedule/${vehicleId}`, { schedule });
const vehicleRow = (id: unknown) => db("vehicles").where({ id }).first();

const WEEKDAY = getWeekdayFromDate(FUTURE_DATE);
const OTHER_WEEKDAY = WEEKDAY === "Mon" ? "Tue" : "Mon";

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("a vehicle with an upcoming allocation (2031-03-04, 09:00-11:00)", () => {
  it("cannot become unavailable, and the 409 lists the clashing trip", async () => {
    const { tic, id, tripIds, vehicles } = await forwardedRequisition();
    const vehicleId = vehicles[0]!.id;

    for (const body of [
      { operationalStatus: "Under Maintenance" },
      { operationalStatus: "Out-of-Service" },
      { availableForRequisition: false },
    ]) {
      const res = await patchVehicle(tic, vehicleId, body);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("VEHICLE_HAS_UPCOMING_ALLOCATIONS");
      expect(res.body.error.details.allocations).toEqual([
        expect.objectContaining({
          requisitionId: id,
          tripId: tripIds[0],
          date: FUTURE_DATE,
          startTime: "09:00",
          endTime: "11:00",
        }),
      ]);
    }
    const row = await vehicleRow(vehicleId);
    expect(row.operational_status).toBe("Active");
    expect(row.available_for_requisition).toBe(1);

    // other edits are not affected
    expect((await patchVehicle(tic, vehicleId, { category: "Jeep" })).status).toBe(200);
  });

  it("cannot get an off-day that falls on it, new or by editing", async () => {
    const { tic, vehicles } = await forwardedRequisition();
    const vehicleId = vehicles[0]!.id;
    const create = (body: object) => post(tic, "/off-days", { vehicleId, ...body });

    const onDate = await create({ type: "One-time", date: FUTURE_DATE });
    expect(onDate.status).toBe(409);
    expect(onDate.body.error.code).toBe("OFFDAY_CLASHES_WITH_ALLOCATIONS");
    expect(onDate.body.error.details.allocations).toHaveLength(1);
    expect((await create({ type: "Recurring", weekday: WEEKDAY })).status).toBe(409);

    // another date / another weekday is fine
    const free = await create({ type: "One-time", date: "2031-03-05" });
    expect(free.status).toBe(201);
    expect((await create({ type: "Recurring", weekday: OTHER_WEEKDAY })).status).toBe(201);

    // moving an existing off-day onto the allocated date is refused too
    const moved = await patchOffDay(tic, free.body.id, { date: FUTURE_DATE });
    expect(moved.status).toBe(409);
    expect(moved.body.error.code).toBe("OFFDAY_CLASHES_WITH_ALLOCATIONS");
    const stored = await db("vehicle_off_days").where({ id: free.body.id }).first();
    expect(stored.off_date).toBe("2031-03-05");
  });

  it("cannot get a student-transport schedule that is busy when the trip starts", async () => {
    const { tic, vehicles } = await forwardedRequisition();
    const vehicleId = vehicles[0]!.id;

    const busy = await putSchedule(tic, vehicleId, { [WEEKDAY]: "09:30" });
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe("SCHEDULE_CLASHES_WITH_ALLOCATIONS");
    expect(busy.body.error.details.allocations).toHaveLength(1);

    // free at the start time (not before it), or busy on another weekday, is fine
    expect((await putSchedule(tic, vehicleId, { [WEEKDAY]: "09:00" })).status).toBe(201);
    expect((await putSchedule(tic, vehicleId, { [OTHER_WEEKDAY]: "23:00" })).status).toBe(200);
  });
});

describe("what does not block", () => {
  it("a vehicle with no allocations", async () => {
    const tic = await createStaff("TransportInCharge");
    const empty = await createVehicle();
    const res = await patchVehicle(tic, empty.id, { operationalStatus: "Under Maintenance" });
    expect(res.status).toBe(200);
  });

  it("an allocation dated in the past", async () => {
    const { tic, id, vehicles } = await forwardedRequisition();
    await db("allocations").where({ requisition_id: id }).update({ alloc_date: "2000-01-01" });
    const body = { operationalStatus: "Under Maintenance" };
    expect((await patchVehicle(tic, vehicles[0]!.id, body)).status).toBe(200);
  });

  it("an upcoming allocation whose trip is already Completed", async () => {
    const { tic, id, vehicles } = await forwardedRequisition();
    await db("trips").where({ requisition_id: id }).update({ status: "Completed" });
    const vehicleId = vehicles[0]!.id;
    const retire = await patchVehicle(tic, vehicleId, { availableForRequisition: false });
    expect(retire.status).toBe(200);
    const offDay = { vehicleId, type: "One-time", date: FUTURE_DATE };
    expect((await post(tic, "/off-days", offDay)).status).toBe(201);
  });
});

describe("concurrency", () => {
  it("assigning a vehicle and taking it out of service at once: exactly one wins", async () => {
    const tic = await createStaff("TransportInCharge");
    const applicant = await createOnboardedUser("Teacher");
    const body = submitBody({ requisitionType: "Club", trips: [officialTrip()] });
    const created = (await post(applicant, "/requisitions", body)).body;
    const driver = await createDriver();
    const vehicle = await createVehicle({
      category: "Microbus",
      operational_status: "Active",
      available_for_requisition: 1,
      permanent_driver_id: driver.id,
    });

    const [assign, retire] = await Promise.all([
      put(tic, `/trips/${created.trips[0].id}/allocation`, { vehicleId: vehicle.id }),
      patchVehicle(tic, vehicle.id, { operationalStatus: "Out-of-Service" }),
    ]);
    expect([assign.status, retire.status].sort()).toEqual([200, 409]);

    // never an out-of-service vehicle that still carries an upcoming trip
    const allocations = await db("allocations").where({ vehicle_id: vehicle.id });
    const row = await vehicleRow(vehicle.id);
    expect(row.operational_status === "Out-of-Service" && allocations.length > 0).toBe(false);
  });
});
