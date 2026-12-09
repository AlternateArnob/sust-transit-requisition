import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createOnboardedUser, createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";
import { approvedRequisition, forwardedRequisition, post } from "../helpers/workflow.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const get = (user: Row, path: string) => request(app).get(`${BASE}${path}`).set(bearer(user));
const complete = (user: Row, tripId: string) => post(user, `/trips/${tripId}/complete`);
const mileage = (user: Row, tripId: string, body: object) =>
  post(user, `/trips/${tripId}/mileage`, body);
const statusOf = async (id: string) => (await db("requisitions").where({ id }).first()).status;

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("trip completion", () => {
  it("completes approved trips; the requisition is Completed only when none is left open", async () => {
    const { tic, id, tripIds } = await approvedRequisition(2);
    const first = await complete(tic, tripIds[0]!);
    expect(first.status).toBe(200);
    expect(first.body.status).toBe("Approved"); // the second trip is still Approved
    expect(first.body.trips[0].status).toBe("Completed");

    const second = await complete(tic, tripIds[1]!);
    expect(second.status).toBe(200);
    expect(second.body.status).toBe("Completed");
    expect(await db("audit_logs").where({ action: "trip.completed" })).toHaveLength(2);

    expect((await complete(tic, tripIds[0]!)).status).toBe(409); // already completed
    expect(await statusOf(id)).toBe("Completed");
  });

  it("a rejected sibling does not hold the requisition back", async () => {
    const { ta, tic, id, tripIds } = await forwardedRequisition(2);
    await post(ta, `/trips/${tripIds[0]}/approve`);
    await post(ta, `/trips/${tripIds[1]}/reject`, { reason: "Other" });
    expect(await statusOf(id)).toBe("Partially Approved");
    const res = await complete(tic, tripIds[0]!);
    expect(res.body.status).toBe("Completed");
  });

  it("only Approved trips, only the Transport In-Charge, and only visible trips", async () => {
    const { tic, applicant, tripIds } = await forwardedRequisition(); // trip still Pending
    expect((await complete(tic, tripIds[0]!)).status).toBe(409); // requisition not decided yet
    const approved = await approvedRequisition();
    for (const user of [approved.applicant, approved.ta, await createStaff("SuperAdmin")]) {
      expect((await complete(user, approved.tripIds[0]!)).status).toBe(403);
    }
    expect((await complete(applicant, tripIds[0]!)).status).toBe(403);
    expect((await complete(approved.tic, "9f0c3b6e-1c6b-4a3a-8d55-0a1f5f1f6a11")).status).toBe(404);
    expect((await complete(approved.tic, "not-a-uuid")).status).toBe(422);
  });
});

describe("recording mileage", () => {
  it("records a Completed personal trip, rounds to 2 decimals and makes it Ready for Accounts", async () => {
    const { tic, applicant, id, tripIds } = await approvedRequisition(1, {
      requisitionType: "Personal",
    });
    await complete(tic, tripIds[0]!);
    await db("notifications").delete();

    const res = await mileage(tic, tripIds[0]!, { distanceKm: 12.345 });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("Ready for Accounts");
    expect(res.body.mileageStatus).toEqual({ kind: "recorded", distanceKm: 12.35 });
    const [entry] = await db("mileage_entries");
    expect(Number(entry.distance_km)).toBe(12.35);
    const notes = await db("notifications");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ recipient_user_id: applicant.id, type: "Mileage Recorded" });
    expect(await db("audit_logs").where({ action: "mileage.recorded" })).toHaveLength(1);
    expect(await statusOf(id)).toBe("Ready for Accounts");

    // one entry per trip
    const again = await mileage(tic, tripIds[0]!, { distanceKm: 5 });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("MILEAGE_ALREADY_RECORDED");
  });

  it("needs a Completed trip and a distance above zero", async () => {
    const { ta, tripIds } = await approvedRequisition(1, { requisitionType: "Personal" });
    expect((await mileage(ta, tripIds[0]!, { distanceKm: 5 })).status).toBe(409); // not completed
    await complete(ta, tripIds[0]!);
    const invalid = [{}, { distanceKm: 0 }, { distanceKm: -3 }, { distanceKm: "5" }, { km: 5 }];
    for (const body of invalid) {
      expect((await mileage(ta, tripIds[0]!, body)).status).toBe(422);
    }
    expect(await db("mileage_entries")).toHaveLength(0);
  });

  it("is not available for students, non-personal requisitions, or other roles", async () => {
    const student = await approvedRequisition(1, {
      requisitionType: "Personal",
      profile: "Student",
    });
    await complete(student.tic, student.tripIds[0]!);
    expect((await mileage(student.tic, student.tripIds[0]!, { distanceKm: 5 })).status).toBe(409);

    const club = await approvedRequisition(1);
    await complete(club.tic, club.tripIds[0]!);
    expect((await mileage(club.tic, club.tripIds[0]!, { distanceKm: 5 })).status).toBe(409);

    const personal = await approvedRequisition(1, { requisitionType: "Personal" });
    await complete(personal.tic, personal.tripIds[0]!);
    for (const user of [personal.applicant, await createStaff("SuperAdmin")]) {
      expect((await mileage(user, personal.tripIds[0]!, { distanceKm: 5 })).status).toBe(403);
    }
  });
});

describe("mileage lists", () => {
  it("awaiting -> recorded, and each role sees only what it should", async () => {
    const { tic, ta, applicant, id, tripIds } = await approvedRequisition(1, {
      requisitionType: "Personal",
      profile: "Officer",
    });
    const stranger = await createOnboardedUser("Teacher");
    const superAdmin = await createStaff("SuperAdmin");

    expect((await get(tic, "/mileage/awaiting")).body.data).toEqual([]); // not completed yet
    const kindOf = async () =>
      (await get(applicant, "/mileage/mine")).body.data[0].mileageStatus.kind;
    expect(await kindOf()).toBe("not-ready");

    await complete(tic, tripIds[0]!);
    const awaiting = await get(ta, "/mileage/awaiting");
    expect(awaiting.status).toBe(200);
    expect(awaiting.body.meta.total).toBe(1);
    expect(awaiting.body.data[0]).toMatchObject({
      tripId: tripIds[0],
      requisitionId: id,
      tripStatus: "Completed",
    });
    expect(awaiting.body.data[0].vehicle.registrationNumber).toBeTruthy();
    expect(await kindOf()).toBe("awaiting");

    await mileage(tic, tripIds[0]!, { distanceKm: 8 });
    expect((await get(tic, "/mileage/awaiting")).body.data).toEqual([]);

    const all = await get(superAdmin, "/mileage");
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(1);
    expect(all.body.data[0]).toMatchObject({ requisitionId: id, distanceKm: 8 });
    expect(all.body.data[0].recordedAt).toMatch(/Z$/);

    const mine = await get(applicant, "/mileage/mine");
    expect(mine.body.data[0]).toMatchObject({
      requisitionId: id,
      mileageStatus: { kind: "recorded", distanceKm: 8 },
      entries: [{ tripId: tripIds[0], distanceKm: 8 }],
    });
    expect((await get(stranger, "/mileage/mine")).body.data).toEqual([]);

    expect((await get(superAdmin, "/mileage/awaiting")).status).toBe(403);
    expect((await get(applicant, "/mileage")).status).toBe(403);
    expect((await get(tic, "/mileage/mine")).status).toBe(403);
  });
});

describe("trips whose scheduled time has ended", () => {
  const setDate = (tripId: string, offsetDays: number) =>
    db("trips")
      .where({ id: tripId })
      .update({
        trip_date: new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10),
      });

  it("are listed by themselves, and saving mileage completes the trip in the same step", async () => {
    const { tic, applicant, id, tripIds } = await approvedRequisition(1, {
      requisitionType: "Personal",
      profile: "Teacher",
    });
    const tripId = tripIds[0]!;

    // Before the scheduled end: not listed, and mileage is refused.
    await setDate(tripId, 2);
    expect((await get(tic, "/mileage/awaiting")).body.data).toEqual([]);
    expect((await mileage(tic, tripId, { distanceKm: 5 })).status).toBe(409);

    // After it: listed as Approved, with no manual "mark completed".
    await setDate(tripId, -2);
    const listed = await get(tic, "/mileage/awaiting");
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0]).toMatchObject({ tripId, tripStatus: "Approved" });

    const saved = await mileage(tic, tripId, { distanceKm: 12.5 });
    expect(saved.status).toBe(201);
    expect(saved.body.status).toBe("Ready for Accounts");
    expect(saved.body.trips[0].status).toBe("Completed");
    expect(await statusOf(id)).toBe("Ready for Accounts");
    expect(await db("audit_logs").where({ action: "trip.completed", entity_id: id })).toHaveLength(
      1,
    );
    expect((await get(tic, "/mileage/awaiting")).body.data).toEqual([]);
    expect((await get(applicant, "/mileage/mine")).body.data[0].mileageStatus.kind).toBe(
      "recorded",
    );
  });

  it("never list a requisition that needs no mileage", async () => {
    const { tic, tripIds } = await approvedRequisition(1, { requisitionType: "Club" });
    await setDate(tripIds[0]!, -2);
    expect((await get(tic, "/mileage/awaiting")).body.data).toEqual([]);
    expect((await mileage(tic, tripIds[0]!, { distanceKm: 5 })).status).toBe(409);
    expect((await db("trips").where({ id: tripIds[0] }).first()).status).toBe("Approved");
  });
});
