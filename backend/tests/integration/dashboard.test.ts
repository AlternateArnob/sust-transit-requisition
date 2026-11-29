import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import {
  createAllocation,
  createDriver,
  createRequisition,
  createTrip,
  createUser,
  createVehicle,
} from "../helpers/factories.js";
import { createHead, createOnboardedUser, createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const get = (user: Row, path: string) => request(app).get(`${BASE}${path}`).set(bearer(user));

const ALL_STATUSES = [
  "Draft",
  "Pending Recommendation",
  "Information Requested",
  "Recommended",
  "Pending on Transport Office",
  "Pending Administrator",
  "Partially Approved",
  "Approved",
  "Completed",
  "Ready for Accounts",
  "Rejected",
];

/** An all-zero `byStatus` with a few statuses set. */
const byStatus = (counts: Record<string, number>) =>
  Object.fromEntries(ALL_STATUSES.map((status) => [status, counts[status] ?? 0]));

let tick = 0;
/** Inserts a notification; `created_at` only matters for ordering, which these tests do not use. */
async function addNote(recipient: Row, overrides: Row = {}): Promise<void> {
  await db("notifications").insert({
    id: randomUUID(),
    recipient_user_id: recipient.id,
    type: "Trip Approved",
    message: `Message ${++tick}`,
    link_type: "requisition",
    link_id: "TRS-2026-001",
    ...overrides,
  });
}

/** A requisition with one trip per entry of `tripStatuses`. */
async function requisitionWithTrips(
  requesterId: unknown,
  overrides: Row,
  tripStatuses: string[],
): Promise<{ requisition: Row; trips: Row[] }> {
  const requisition = await createRequisition(requesterId as string, overrides);
  const trips: Row[] = [];
  for (const [position, status] of tripStatuses.entries()) {
    trips.push(await createTrip(requisition.id as string, { position, status }));
  }
  return { requisition, trips };
}

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  tick = 0;
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(() => db.destroy());

describe("dashboard routes: who may call what", () => {
  it("allows the Transport Office roles on /operations and the applicant roles on /applicant", async () => {
    const roles = {
      TransportInCharge: await createStaff("TransportInCharge"),
      TransportAdministrator: await createStaff("TransportAdministrator"),
      SuperAdmin: await createStaff("SuperAdmin"),
      Applicant: await createOnboardedUser("Teacher"),
      DepartmentHead: await createHead({ department: "Physics" }),
    };
    const operationsAllowed = ["TransportInCharge", "TransportAdministrator", "SuperAdmin"];
    const applicantAllowed = ["Applicant", "DepartmentHead"];

    for (const [role, user] of Object.entries(roles)) {
      const operations = await get(user, "/dashboard/operations");
      expect(operations.status, `${role} on /dashboard/operations`).toBe(
        operationsAllowed.includes(role) ? 200 : 403,
      );
      const applicant = await get(user, "/dashboard/applicant");
      expect(applicant.status, `${role} on /dashboard/applicant`).toBe(
        applicantAllowed.includes(role) ? 200 : 403,
      );
    }
  });

  it("rejects callers without a token (401) and onboarding-scope tokens (403)", async () => {
    const applicant = await createOnboardedUser("Teacher");
    const staff = await createStaff("TransportInCharge");
    for (const path of ["/dashboard/operations", "/dashboard/applicant"]) {
      expect((await request(app).get(`${BASE}${path}`)).status).toBe(401);
    }
    const onboarding = await request(app)
      .get(`${BASE}/dashboard/applicant`)
      .set(bearer(applicant, "onboarding"));
    expect(onboarding.status).toBe(403);
    const onboardingStaff = await request(app)
      .get(`${BASE}/dashboard/operations`)
      .set(bearer(staff, "onboarding"));
    expect(onboardingStaff.status).toBe(403);
  });
});

describe("GET /dashboard/operations", () => {
  it("counts vehicles by operational status and active drivers with aggregate queries", async () => {
    const tic = await createStaff("TransportInCharge");
    await createVehicle();
    await createVehicle();
    await createVehicle({ operational_status: "Under Maintenance" });
    await createVehicle({ operational_status: "Out-of-Service" });
    await createDriver();
    await createDriver();
    await createDriver({ status: "Inactive" });

    const res = await get(tic, "/dashboard/operations");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      totalVehicles: 4,
      activeVehicles: 2,
      underMaintenance: 1,
      activeDrivers: 2,
      todaysAllocations: [],
      pendingRequisitions: 0,
      unreadNotifications: 0,
    });
  });

  it("lists today's allocations by the Asia/Dhaka date, with their vehicle, driver and trip context", async () => {
    // 20:30 UTC on 29 Nov is already 02:30 on 30 Nov in Dhaka (UTC+6).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T20:30:00Z"));

    const tic = await createStaff("TransportInCharge");
    const requester = await createOnboardedUser("Teacher", { full_name: "Dr. Rahim" });
    const driver = await createDriver({ name: "Karim Mia" });
    const bus = await createVehicle({
      registration_number: "SYLHET-BUS-1",
      category: "Hino Bus",
    });
    const car = await createVehicle({ registration_number: "SYLHET-CAR-2", category: "Car" });

    const allocate = async (
      vehicle: Row,
      date: string,
      start: string,
      end: string,
      overrides: Row = {},
    ) => {
      const { requisition, trips } = await requisitionWithTrips(
        requester.id,
        { status: "Approved", requester_name: "Dr. Rahim", purpose: `Trip on ${date} ${start}` },
        ["Approved"],
      );
      await db("trips")
        .where({ id: trips[0]!.id })
        .update({ trip_date: date, start_time: start, end_time: end, vehicle_category: "Car" });
      return createAllocation(
        {
          requisitionId: requisition.id as string,
          tripId: trips[0]!.id as string,
          vehicleId: vehicle.id as string,
          allocatedBy: tic.id as string,
        },
        { alloc_date: date, start_time: start, end_time: end, ...overrides },
      );
    };

    const later = await allocate(bus, "2026-11-30", "10:00", "12:00", { driver_id: driver.id });
    const earlier = await allocate(car, "2026-11-30", "08:30", "09:30");
    await allocate(car, "2026-11-29", "09:00", "10:00"); // the UTC date, but yesterday in Dhaka
    await allocate(car, "2026-12-01", "09:00", "10:00"); // tomorrow

    const res = await get(tic, "/dashboard/operations");
    expect(res.status).toBe(200);
    expect(res.body.todaysAllocations).toEqual([
      {
        id: earlier.id,
        requisitionId: earlier.requisition_id,
        tripId: earlier.trip_id,
        vehicleId: car.id,
        vehicleRegistrationNumber: "SYLHET-CAR-2",
        vehicleCategory: "Car",
        date: "2026-11-30",
        startTime: "08:30",
        endTime: "09:30",
        requesterName: "Dr. Rahim",
        purpose: "Trip on 2026-11-30 08:30",
        requestedVehicleCategory: "Car",
      },
      {
        id: later.id,
        requisitionId: later.requisition_id,
        tripId: later.trip_id,
        vehicleId: bus.id,
        vehicleRegistrationNumber: "SYLHET-BUS-1",
        vehicleCategory: "Hino Bus",
        driverId: driver.id,
        driverName: "Karim Mia",
        date: "2026-11-30",
        startTime: "10:00",
        endTime: "12:00",
        requesterName: "Dr. Rahim",
        purpose: "Trip on 2026-11-30 10:00",
        requestedVehicleCategory: "Car",
      },
    ]);
  });

  it("counts the caller's own queue: In-Charge, Administrator, and both for a Super Admin", async () => {
    const tic = await createStaff("TransportInCharge");
    const ta = await createStaff("TransportAdministrator");
    const superAdmin = await createStaff("SuperAdmin");
    const requester = await createOnboardedUser("Teacher");

    const inQueue = async (status: string, tripStatuses: string[] = ["Pending"]) =>
      requisitionWithTrips(requester.id, { status }, tripStatuses);

    // In-Charge queue
    await inQueue("Recommended");
    await inQueue("Pending on Transport Office");
    await inQueue("Pending on Transport Office");
    // Administrator queue: Pending Administrator, and Partially Approved only while a trip waits
    await inQueue("Pending Administrator");
    await inQueue("Partially Approved", ["Approved", "Pending"]);
    await inQueue("Partially Approved", ["Approved", "Rejected"]); // nothing left to decide
    // In nobody's queue
    await inQueue("Draft");
    await inQueue("Pending Recommendation");
    await inQueue("Information Requested");
    await inQueue("Approved", ["Approved"]);
    await inQueue("Completed", ["Completed"]);
    await inQueue("Ready for Accounts", ["Completed"]);
    await inQueue("Rejected", ["Rejected"]);

    const count = async (user: Row) =>
      (await get(user, "/dashboard/operations")).body.pendingRequisitions;
    expect(await count(tic)).toBe(3);
    expect(await count(ta)).toBe(2);
    expect(await count(superAdmin)).toBe(5);
  });

  it("returns the caller's own unread notifications only", async () => {
    const tic = await createStaff("TransportInCharge");
    const other = await createStaff("TransportAdministrator");
    await addNote(tic);
    await addNote(tic);
    await addNote(tic, { is_read: 1 });
    await addNote(other);

    expect((await get(tic, "/dashboard/operations")).body.unreadNotifications).toBe(2);
    expect((await get(other, "/dashboard/operations")).body.unreadNotifications).toBe(1);
  });

  it("adds the Transport Office accounts overview for a Super Admin only", async () => {
    const superAdmin = await createStaff("SuperAdmin");
    const tic = await createStaff("TransportInCharge");
    await createStaff("TransportInCharge", { is_active: 0 });
    await createStaff("TransportAdministrator");
    await createStaff("SuperAdmin", { is_active: 0 });
    await createOnboardedUser("Teacher", { is_active: 0 }); // not a Transport Office account
    await createHead({ department: "Physics" });
    await createUser({ role: "Applicant" });

    const asSuper = await get(superAdmin, "/dashboard/operations");
    expect(asSuper.body.accounts).toEqual({
      total: 5,
      byRole: { TransportInCharge: 2, TransportAdministrator: 1, SuperAdmin: 2 },
      deactivated: 2,
    });

    const asTic = await get(tic, "/dashboard/operations");
    expect(asTic.body).not.toHaveProperty("accounts");
  });
});

describe("GET /dashboard/applicant", () => {
  it("returns zeros and no recent items for someone without requisitions", async () => {
    const applicant = await createOnboardedUser("Student");
    const res = await get(applicant, "/dashboard/applicant");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      total: 0,
      byStatus: byStatus({}),
      tripCounts: { Pending: 0, Approved: 0, Rejected: 0, Completed: 0 },
      pendingMileage: 0,
      recent: [],
    });
  });

  it("counts requisitions by status and trips by status, and lists the five newest", async () => {
    const me = await createOnboardedUser("Teacher");
    const someoneElse = await createOnboardedUser("Teacher");
    const staff = await createStaff("TransportInCharge");
    const vehicle = await createVehicle();

    const make = async (
      minutesAgo: number,
      status: string,
      tripStatuses: string[],
      requesterId: unknown = me.id,
    ) =>
      requisitionWithTrips(
        requesterId,
        {
          status,
          applicant_profile: "Teacher",
          created_at: new Date(Date.UTC(2026, 10, 20, 12, 0, 0) - minutesAgo * 60_000),
        },
        tripStatuses,
      );

    const draft = await make(60, "Draft", ["Pending"]);
    await make(50, "Pending Recommendation", ["Pending"]);
    await make(40, "Pending on Transport Office", ["Pending"]);
    await make(30, "Approved", ["Approved"]);
    await make(20, "Partially Approved", ["Approved", "Rejected"]);
    await make(10, "Rejected", ["Rejected"]);
    const completed = await make(0, "Completed", ["Completed"]);
    await createAllocation({
      requisitionId: completed.requisition.id as string,
      tripId: completed.trips[0]!.id as string,
      vehicleId: vehicle.id as string,
      allocatedBy: staff.id as string,
    });
    await make(5, "Approved", ["Approved", "Approved"], someoneElse.id); // not mine

    const res = await get(me, "/dashboard/applicant");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(7);
    expect(res.body.byStatus).toEqual(
      byStatus({
        Draft: 1,
        "Pending Recommendation": 1,
        "Pending on Transport Office": 1,
        Approved: 1,
        "Partially Approved": 1,
        Rejected: 1,
        Completed: 1,
      }),
    );
    expect(res.body.tripCounts).toEqual({ Pending: 3, Approved: 2, Rejected: 2, Completed: 1 });
    expect(res.body.pendingMileage).toBe(1);

    // The five newest, newest first, each in the same shape as GET /requisitions/mine.
    expect(res.body.recent).toHaveLength(5);
    expect(res.body.recent.map((r: { id: string }) => r.id)).not.toContain(draft.requisition.id);
    const mine = await get(me, "/requisitions/mine");
    expect(res.body.recent).toEqual(mine.body.data.slice(0, 5));
    expect(res.body.recent[0].id).toBe(completed.requisition.id);
  });

  it("counts only completed, allocated trips of mileage-eligible requisitions without an entry", async () => {
    const teacher = await createOnboardedUser("Teacher");
    const student = await createOnboardedUser("Student");
    const staff = await createStaff("TransportInCharge");
    const vehicle = await createVehicle();

    const allocateTrip = (requisition: Row, trip: Row) =>
      createAllocation({
        requisitionId: requisition.id as string,
        tripId: trip.id as string,
        vehicleId: vehicle.id as string,
        allocatedBy: staff.id as string,
      });

    // Eligible (Personal, Teacher): three completed trips.
    const eligible = await requisitionWithTrips(
      teacher.id,
      { status: "Completed", requisition_type: "Personal", applicant_profile: "Teacher" },
      ["Completed", "Completed", "Completed"],
    );
    const [awaiting, recorded, unallocated] = eligible.trips as [Row, Row, Row];
    await allocateTrip(eligible.requisition, awaiting); // counts
    await allocateTrip(eligible.requisition, recorded);
    await db("mileage_entries").insert({
      id: randomUUID(),
      requisition_id: eligible.requisition.id,
      trip_id: recorded.id,
      distance_km: 12.5,
      recorded_by: staff.id,
      recorded_at: new Date(),
    });
    expect(unallocated).toBeDefined(); // completed but never allocated: does not count

    // Approved but not completed yet.
    const notDone = await requisitionWithTrips(
      teacher.id,
      { status: "Approved", requisition_type: "Personal", applicant_profile: "Teacher" },
      ["Approved"],
    );
    await allocateTrip(notDone.requisition, notDone.trips[0]!);

    // Not Personal.
    const official = await requisitionWithTrips(
      teacher.id,
      {
        status: "Completed",
        requisition_type: "Departmental/Official",
        applicant_profile: "Teacher",
      },
      ["Completed"],
    );
    await allocateTrip(official.requisition, official.trips[0]!);

    expect((await get(teacher, "/dashboard/applicant")).body.pendingMileage).toBe(1);

    // A Student's Personal requisition is not mileage-eligible at all.
    const studentTrip = await requisitionWithTrips(
      student.id,
      { status: "Completed", requisition_type: "Personal", applicant_profile: "Student" },
      ["Completed"],
    );
    await allocateTrip(studentTrip.requisition, studentTrip.trips[0]!);
    expect((await get(student, "/dashboard/applicant")).body.pendingMileage).toBe(0);
  });

  it("shows a Department Head only their own requisitions, never those of their department", async () => {
    const department = "Computer Science and Engineering";
    const head = await createHead({ department });
    const colleague = await createOnboardedUser("Teacher", { department });
    await requisitionWithTrips(head.id, { status: "Pending on Transport Office" }, ["Pending"]);
    await requisitionWithTrips(head.id, { status: "Draft" }, ["Pending"]);
    // In the head's scope, waiting for their recommendation, but not theirs.
    await requisitionWithTrips(colleague.id, { status: "Pending Recommendation", department }, [
      "Pending",
    ]);
    await requisitionWithTrips(colleague.id, { status: "Approved", department }, ["Approved"]);

    const res = await get(head, "/dashboard/applicant");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.byStatus).toEqual(byStatus({ "Pending on Transport Office": 1, Draft: 1 }));
    expect(res.body.tripCounts).toEqual({ Pending: 2, Approved: 0, Rejected: 0, Completed: 0 });
    expect(res.body.recent).toHaveLength(2);
    for (const item of res.body.recent) expect(item.requesterId).toBe(head.id);
  });
});
