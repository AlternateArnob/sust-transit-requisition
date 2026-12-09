import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { currentApplicationYear } from "../../src/modules/requisitions/applicationNumber.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createUser } from "../helpers/factories.js";
import {
  DEPARTMENT,
  FUTURE_DATE,
  OFFICE,
  PAST_DATE,
  createHead,
  createOnboardedUser,
  createStaff,
  draftBody,
  makeHead,
  officialTrip,
  personalTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();
const YEAR = currentApplicationYear();

type Row = Record<string, unknown>;

const post = (user: Row, body: object) =>
  request(app).post(`${BASE}/requisitions`).set(bearer(user)).send(body);
const reqRow = (id: unknown) => db("requisitions").where({ id }).first();
const tripRows = (id: unknown) => db("trips").where({ requisition_id: id }).orderBy("position");
const auditRows = (action: string) => db("audit_logs").where({ action }).orderBy("id");
const notifications = () => db("notifications").orderBy("created_at").orderBy("id");

const paths = (res: request.Response): string[] =>
  res.body.error.details.map((d: { path: string }) => d.path);

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("access control", () => {
  it("requires authentication", async () => {
    expect((await request(app).post(`${BASE}/requisitions`).send({})).status).toBe(401);
  });

  it.each(["TransportInCharge", "TransportAdministrator", "SuperAdmin"])(
    "gives a %s 403 on create",
    async (role) => {
      const res = await post(await createStaff(role), submitBody());
      expect(res.status).toBe(403);
      expect(await db("requisitions").count({ c: "*" }).first()).toMatchObject({ c: 0 });
    },
  );

  it("refuses an onboarding-scope token", async () => {
    const user = await createOnboardedUser();
    const res = await request(app)
      .post(`${BASE}/requisitions`)
      .set(bearer(user, "onboarding"))
      .send(submitBody());
    expect(res.status).toBe(403);
  });

  it.each(["Applicant", "DepartmentHead"])("lets a %s create", async (role) => {
    const user = await createOnboardedUser("Teacher", { role });
    expect((await post(user, submitBody())).status).toBe(201);
  });
});

describe("first status of a submission (Part 1 §11.3)", () => {
  it.each([
    ["Teacher", "Departmental/Official", "Pending Recommendation"],
    ["Student", "Departmental/Official", "Pending Recommendation"],
    ["Officer", "Departmental/Official", "Pending Recommendation"],
    ["Teacher", "Personal", "Pending on Transport Office"],
    ["Student", "Personal", "Pending on Transport Office"],
    ["Teacher", "Club", "Pending on Transport Office"],
  ])("%s + %s -> %s", async (profile, type, expected) => {
    const user = await createOnboardedUser(profile as "Teacher");
    const body =
      type === "Personal"
        ? submitBody({ requisitionType: type })
        : submitBody({ requisitionType: type, trips: [officialTrip()] });
    const res = await post(user, body);
    expect(res.status).toBe(201);
    expect(res.body.status).toBe(expected);
  });

  it("sends the head's own official requisition straight to the Transport Office", async () => {
    const head = await makeHead(await createOnboardedUser("Teacher"), { department: DEPARTMENT });
    const res = await post(
      head,
      submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] }),
    );
    expect(res.body.status).toBe("Pending on Transport Office");
  });

  it("still asks for a recommendation from a head of another department", async () => {
    const head = await makeHead(await createOnboardedUser("Teacher"), { department: "Physics" });
    const res = await post(
      head,
      submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] }),
    );
    expect(res.body.status).toBe("Pending Recommendation");
  });
});

describe("what the server decides", () => {
  it("builds the response from the stored data, with the requester from the token", async () => {
    const user = await createOnboardedUser("Teacher");
    const res = await post(user, submitBody());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: `TRS-${YEAR}-001`,
      requesterId: user.id,
      requesterName: user.full_name,
      applicantProfile: "Teacher",
      department: DEPARTMENT,
      contactNumber: "01711111111",
      requisitionType: "Personal",
      purpose: "Visit the bank",
      startDate: FUTURE_DATE,
      endDate: FUTURE_DATE,
      scheduleType: "Single",
      status: "Pending on Transport Office",
      mileageStatus: { kind: "not-ready" },
    });
    expect(res.body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(res.body.trips).toHaveLength(1);
    expect(res.body.trips[0]).toMatchObject({
      date: FUTURE_DATE,
      startTime: "09:00",
      endTime: "11:00",
      vehicleCategory: "Any",
      route: "Campus to Zindabazar and Return to Campus",
      stoppageSequence: ["Campus", "Zindabazar", "Campus"],
      passengerGroups: [],
      status: "Pending",
    });
    expect(res.body.trips[0].allocation).toBeUndefined();
  });

  it("uses the office as the department of an officer", async () => {
    const officer = await createOnboardedUser("Officer");
    const res = await post(officer, submitBody());
    expect(res.body.department).toBe(OFFICE);
    expect(res.body.applicantProfile).toBe("Officer");
  });

  it.each([
    ["status", { status: "Approved" }],
    ["requesterId", { requesterId: "someone-else" }],
    ["id", { id: "TRS-2026-999" }],
    ["applicantProfile", { applicantProfile: "Officer" }],
  ])("rejects a client-supplied %s with 422", async (key, extra) => {
    const user = await createOnboardedUser();
    const res = await post(user, submitBody(extra));
    expect(res.status).toBe(422);
    expect(paths(res)).toContain(key);
    expect(await db("requisitions").count({ c: "*" }).first()).toMatchObject({ c: 0 });
  });

  it("builds the route of an official trip from the route text", async () => {
    const user = await createOnboardedUser();
    const res = await post(
      user,
      submitBody({
        requisitionType: "Departmental/Official",
        trips: [officialTrip({ routeText: "Campus => Airport\nAmbarkhana > Campus" })],
      }),
    );
    expect(res.body.trips[0]).toMatchObject({
      route: "Campus → Airport → Ambarkhana → Campus",
      stoppageSequence: ["Campus", "Airport", "Ambarkhana", "Campus"],
      vehicleCategory: "Microbus",
    });
  });

  it("sets the start and end date to the first trip's date and keeps trip order", async () => {
    const user = await createOnboardedUser();
    const res = await post(
      user,
      submitBody({
        requisitionType: "Departmental/Official",
        trips: [
          officialTrip({ date: "2031-05-10" }),
          officialTrip({ date: "2031-05-09", startTime: "13:00", endTime: "14:00" }),
        ],
      }),
    );
    expect(res.body.startDate).toBe("2031-05-10");
    expect(res.body.endDate).toBe("2031-05-10");
    expect(res.body.trips.map((t: { date: string }) => t.date)).toEqual([
      "2031-05-10",
      "2031-05-09",
    ]);
  });

  it("ignores a client trip id on create (the server makes the ids)", async () => {
    const user = await createOnboardedUser();
    const clientId = "11111111-1111-4111-8111-111111111111";
    const res = await post(user, submitBody({ trips: [personalTrip({ id: clientId })] }));
    expect(res.status).toBe(201);
    expect(res.body.trips[0].id).not.toBe(clientId);
  });

  it("takes the contact number from the profile, or from the passenger when the profile has none", async () => {
    const user = await createOnboardedUser("Teacher", { mobile: "01722222222" });
    const first = await post(
      user,
      submitBody({ transportUser: { fullName: "Guest", mobile: "01733333333" } }),
    );
    expect(first.body.contactNumber).toBe("01722222222");
    const draftUser = await createUser({ is_verified: 1, role: "Applicant" });
    const second = await post(
      draftUser,
      draftBody({ transportUser: { fullName: "Guest", mobile: "01733333333" } }),
    );
    expect(second.body.contactNumber).toBe("01733333333");
    expect(second.body.requesterName).toBe("Guest");
  });
});

describe("application numbers (Part 1 §10.4)", () => {
  it("are TRS-<year>-NNN, in order, and drafts use them too", async () => {
    const user = await createOnboardedUser();
    const a = await post(user, submitBody());
    const b = await post(user, draftBody());
    const c = await post(user, submitBody());
    expect([a, b, c].map((r) => r.body.id)).toEqual([
      `TRS-${YEAR}-001`,
      `TRS-${YEAR}-002`,
      `TRS-${YEAR}-003`,
    ]);
  });

  it("are not used up by a failed submission", async () => {
    const user = await createOnboardedUser();
    expect((await post(user, submitBody({ purpose: "" }))).status).toBe(422);
    expect((await post(user, submitBody())).body.id).toBe(`TRS-${YEAR}-001`);
  });

  it("stay distinct and gap-free under 50 parallel creates", async () => {
    const users = await Promise.all([1, 2, 3, 4, 5].map(() => createOnboardedUser()));
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) => post(users[i % users.length]!, submitBody())),
    );
    expect(results.map((r) => r.status)).toEqual(Array(50).fill(201));
    const numbers = results
      .map((r) => Number(String(r.body.id).split("-")[2]))
      .sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(new Set(results.map((r) => r.body.id)).size).toBe(50);
  }, 60_000);

  it("the preview shows the next number without using it", async () => {
    const user = await createOnboardedUser();
    const preview = () => request(app).get(`${BASE}/requisitions/next-number`).set(bearer(user));
    expect((await preview()).body).toEqual({ applicationNumber: `TRS-${YEAR}-001` });
    expect((await preview()).body).toEqual({ applicationNumber: `TRS-${YEAR}-001` });
    await post(user, submitBody());
    expect((await preview()).body).toEqual({ applicationNumber: `TRS-${YEAR}-002` });
  });
});

describe("validation on submit", () => {
  const rejected = async (body: object, ...expectedPaths: string[]) => {
    const user = await createOnboardedUser();
    const res = await post(user, body);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    for (const path of expectedPaths) expect(paths(res)).toContain(path);
    expect(await db("requisitions").count({ c: "*" }).first()).toMatchObject({ c: 0 });
    expect(await db("notifications").count({ c: "*" }).first()).toMatchObject({ c: 0 });
    return res;
  };

  it("needs a purpose", async () => {
    await rejected(submitBody({ purpose: "   " }), "purpose");
    await rejected(submitBody({ purpose: undefined }), "purpose");
  });

  it("limits the purpose to 2000 characters", async () => {
    await rejected(submitBody({ purpose: "x".repeat(2001) }), "purpose");
  });

  it("needs the declaration", async () => {
    const res = await rejected(submitBody({ declarationConfirmed: false }), "declarationConfirmed");
    expect(res.body.error.details[0].message).toBe(
      "You must confirm the declaration before submitting.",
    );
    await rejected(submitBody({ declarationConfirmed: undefined }), "declarationConfirmed");
  });

  it("allows exactly one trip for a Personal requisition", async () => {
    await rejected(submitBody({ trips: [personalTrip(), personalTrip()] }), "trips");
    await rejected(submitBody({ trips: [] }), "trips");
  });

  it("needs a destination for a Personal trip", async () => {
    await rejected(
      submitBody({ trips: [personalTrip({ destination: " " })] }),
      "trips.0.destination",
    );
  });

  it("needs a route of at least two stops for an official trip", async () => {
    await rejected(
      submitBody({
        requisitionType: "Departmental/Official",
        trips: [officialTrip({ routeText: "Campus" })],
      }),
      "trips.0.routeText",
    );
  });

  it("refuses a trip of 3 hours 1 minute", async () => {
    const res = await rejected(
      submitBody({ trips: [personalTrip({ endTime: "12:01" })] }),
      "trips.0.endTime",
    );
    expect(res.body.error.details[0].message).toBe(
      "This trip exceeds the 3-hour vehicle-hold limit.",
    );
  });

  it("allows a trip of exactly 3 hours", async () => {
    const user = await createOnboardedUser();
    const ok = await post(user, submitBody({ trips: [personalTrip({ endTime: "12:00" })] }));
    expect(ok.status).toBe(201);
  });

  it("refuses a trip that ends before it starts", async () => {
    await rejected(
      submitBody({ trips: [personalTrip({ startTime: "11:00", endTime: "09:00" })] }),
      "trips.0.endTime",
    );
  });

  it("refuses a trip date in the past", async () => {
    await rejected(submitBody({ trips: [personalTrip({ date: PAST_DATE })] }), "trips.0.date");
  });

  it("names each missing trip field", async () => {
    await rejected(
      submitBody({ trips: [{ destination: "Zindabazar" }] }),
      "trips.0.date",
      "trips.0.startTime",
      "trips.0.endTime",
    );
  });

  it("reports the problem of the right trip", async () => {
    await rejected(
      submitBody({
        requisitionType: "Departmental/Official",
        trips: [officialTrip(), officialTrip({ endTime: "13:30" })],
      }),
      "trips.1.endTime",
    );
  });

  it("reports every problem at once", async () => {
    const res = await rejected(
      submitBody({
        purpose: "",
        declarationConfirmed: false,
        trips: [personalTrip({ date: PAST_DATE })],
      }),
      "purpose",
      "declarationConfirmed",
      "trips.0.date",
    );
    expect(res.body.error.requestId).toBeTruthy();
  });

  it("needs the passenger's name and mobile when 'same as requester' is unchecked", async () => {
    await rejected(
      submitBody({ transportUser: { fullName: "", mobile: "" } }),
      "transportUser.fullName",
      "transportUser.mobile",
    );
    await rejected(
      submitBody({ transportUser: { fullName: "Guest", mobile: "not a number!" } }),
      "transportUser.mobile",
    );
    const user = await createOnboardedUser();
    const ok = await post(
      user,
      submitBody({ transportUser: { fullName: "Guest", mobile: "01733333333" } }),
    );
    expect(ok.status).toBe(201);
  });

  it.each([
    ["an unknown vehicle category", { vehicleCategory: "Tractor" }, "trips.0.vehicleCategory"],
    ["a bad date", { date: "2031-02-30" }, "trips.0.date"],
    ["a bad time", { startTime: "9:00" }, "trips.0.startTime"],
    ["an unknown trip key", { colour: "red" }, "trips.0.colour"],
  ])("rejects %s", async (_name, trip, path) => {
    await rejected(submitBody({ trips: [personalTrip(trip)] }), path);
  });

  it("rejects an unknown mode, type and key", async () => {
    await rejected(submitBody({ mode: "publish" }), "mode");
    await rejected(submitBody({ requisitionType: "Holiday" }), "requisitionType");
    await rejected(submitBody({ reservedFor: "x" }), "reservedFor");
    await rejected({ requisitionType: "Personal", purpose: "x" }, "mode");
  });

  it("rejects more than 20 trips and a route longer than 600 characters", async () => {
    await rejected(
      submitBody({
        requisitionType: "Departmental/Official",
        trips: Array.from({ length: 21 }, () => officialTrip()),
      }),
      "trips",
    );
    const longStop = "S".repeat(190);
    await rejected(
      submitBody({
        requisitionType: "Departmental/Official",
        trips: [officialTrip({ routeText: [longStop, longStop, longStop, longStop].join(" -> ") })],
      }),
      "trips.0.routeText",
    );
  });
});

describe("profile check", () => {
  it("answers 409 PROFILE_INCOMPLETE and lists what is missing", async () => {
    const user = await createUser({ is_verified: 1, role: "Applicant", full_name: "No Signature" });
    const res = await post(user, submitBody());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PROFILE_INCOMPLETE");
    expect(res.body.error.details.missing).toEqual(
      expect.arrayContaining(["mobile", "signature", "applicantProfile"]),
    );
    expect(await db("requisitions").count({ c: "*" }).first()).toMatchObject({ c: 0 });
  });

  it("does not stop a draft", async () => {
    const user = await createUser({ is_verified: 1, role: "Applicant" });
    expect((await post(user, draftBody())).status).toBe(201);
  });

  it("refuses a student without a registration number", async () => {
    const student = await createOnboardedUser("Student", { student_reg_number: null });
    const res = await post(student, submitBody());
    expect(res.status).toBe(409);
    expect(res.body.error.details.missing).toEqual(["studentRegNumber"]);
  });
});

describe("notifications on submit (Part 1 §13)", () => {
  it("tells the heads with an authority on the unit, and only them", async () => {
    const applicant = await createOnboardedUser("Teacher");
    const head = await createHead({ department: DEPARTMENT });
    // An office that merely shares the department's name is another unit: not notified.
    await createHead({ office: DEPARTMENT });
    await createHead({ department: "Physics" });
    await createHead({ department: DEPARTMENT }, { is_active: 0 });
    await createHead({ department: DEPARTMENT }, { is_verified: 0 });
    await createStaff("TransportInCharge");
    await createStaff("SuperAdmin");

    const res = await post(
      applicant,
      submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] }),
    );
    expect(res.body.status).toBe("Pending Recommendation");

    const rows = await notifications();
    expect(rows.map((r) => r.recipient_user_id).sort()).toEqual([head.id]);
    expect(rows[0]).toMatchObject({
      type: "New Requisition",
      link_type: "requisition",
      link_id: res.body.id,
      is_read: 0,
      message: `${applicant.full_name} submitted an official requisition (Departmental/Official) awaiting your recommendation.`,
    });
  });

  it("tells every active Transport In-Charge when no recommendation is needed", async () => {
    const applicant = await createOnboardedUser("Teacher");
    const first = await createStaff("TransportInCharge");
    const second = await createStaff("TransportInCharge");
    await createStaff("TransportInCharge", { is_active: 0 });
    await createStaff("TransportAdministrator");
    await createHead({ department: DEPARTMENT });

    const res = await post(applicant, submitBody());
    const rows = await notifications();
    expect(rows.map((r) => r.recipient_user_id).sort()).toEqual([first.id, second.id].sort());
    expect(rows[0]).toMatchObject({
      type: "New Requisition",
      link_id: res.body.id,
      message: `${applicant.full_name} submitted a Personal requisition (1 trip)`,
    });
  });

  it("counts several trips in the message", async () => {
    const applicant = await createOnboardedUser("Teacher");
    await createStaff("TransportInCharge");
    await post(
      applicant,
      submitBody({
        requisitionType: "Club",
        trips: [officialTrip(), officialTrip({ startTime: "13:00", endTime: "15:00" })],
      }),
    );
    expect((await notifications())[0]!.message).toContain("(2 trips)");
  });

  it("tells the Super Admins when nobody can recommend the requisition", async () => {
    const applicant = await createOnboardedUser("Teacher");
    const admin = await createStaff("SuperAdmin");
    await createStaff("TransportInCharge");
    await createHead({ department: "Physics" });

    const res = await post(
      applicant,
      submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] }),
    );
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("Pending Recommendation");
    const rows = await notifications();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_user_id: admin.id,
      type: "Configuration",
      link_id: res.body.id,
      message: `No Department Head is configured for ${DEPARTMENT}.`,
    });
  });

  it("creates nothing for a draft", async () => {
    const applicant = await createOnboardedUser("Teacher");
    await createStaff("TransportInCharge");
    await post(applicant, draftBody());
    expect(await notifications()).toHaveLength(0);
  });
});

describe("audit", () => {
  it("records created and submitted with the actor", async () => {
    const user = await createOnboardedUser();
    const res = await post(user, submitBody());
    const [created] = await auditRows("requisition.created");
    const [submitted] = await auditRows("requisition.submitted");
    expect(created).toMatchObject({
      entity_type: "requisition",
      entity_id: res.body.id,
      actor_user_id: user.id,
      actor_role: "Applicant",
    });
    expect(created.after_json).toMatchObject({
      status: "Pending on Transport Office",
      tripCount: 1,
    });
    expect(submitted.before_json).toEqual({ status: "Draft" });
    expect(submitted.after_json).toEqual({ status: "Pending on Transport Office" });
  });

  it("records only 'created' for a draft", async () => {
    const user = await createOnboardedUser();
    await post(user, draftBody());
    expect(await auditRows("requisition.created")).toHaveLength(1);
    expect(await auditRows("requisition.submitted")).toHaveLength(0);
  });
});

describe("drafts on create", () => {
  it("accepts an empty draft", async () => {
    const user = await createOnboardedUser();
    const res = await post(user, draftBody({ requisitionType: "Departmental/Official" }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "Draft",
      purpose: "",
      startDate: "",
      endDate: "",
      trips: [],
    });
  });

  it("stores the complete trips and drops the unfinished ones, without validating the rest", async () => {
    const user = await createOnboardedUser();
    const res = await post(
      user,
      draftBody({
        requisitionType: "Departmental/Official",
        purpose: "  Study tour ",
        trips: [
          officialTrip({ date: PAST_DATE, endTime: "17:00" }), // past and 8 h: fine for a draft
          { date: FUTURE_DATE }, // no times
          officialTrip({ startTime: "15:00", endTime: "09:00" }), // ends before it starts
          officialTrip({ routeText: "Campus" }), // one stop
        ],
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.purpose).toBe("Study tour");
    expect(res.body.trips).toHaveLength(1);
    expect(res.body.startDate).toBe(PAST_DATE);
    expect(await tripRows(res.body.id)).toHaveLength(1);
  });

  it("still checks the format of the fields it is given", async () => {
    const user = await createOnboardedUser();
    const res = await post(user, draftBody({ trips: [{ date: "not-a-date" }] }));
    expect(res.status).toBe(422);
    expect(paths(res)).toContain("trips.0.date");
  });
});

describe("stored data", () => {
  it("keeps the snapshot even when the profile changes later", async () => {
    const user = await createOnboardedUser("Teacher");
    const res = await post(user, submitBody());
    await db("users")
      .where({ id: user.id })
      .update({ full_name: "Changed", department: "Physics" });
    const row = await reqRow(res.body.id);
    expect(row).toMatchObject({ requester_name: user.full_name, department: DEPARTMENT });
  });

  it("stores the trips as pending with an empty passenger-group list", async () => {
    const user = await createOnboardedUser();
    const res = await post(user, submitBody());
    const [trip] = await tripRows(res.body.id);
    expect(trip).toMatchObject({ status: "Pending", position: 0, start_time: "09:00:00" });
    expect(trip.passenger_groups).toEqual([]);
  });
});
