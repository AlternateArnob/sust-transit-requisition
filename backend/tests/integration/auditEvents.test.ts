import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { LOGIN_MAX_FAILED_ATTEMPTS } from "../../src/config/constants.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createVehicle } from "../helpers/factories.js";
import { createStaff } from "../helpers/requisitions.js";
import {
  bearer,
  createFileRow,
  createFreshApplicant,
  createUserWithPassword,
  PASSWORD,
  seedDirectory,
} from "../helpers/session.js";
import { approvedRequisition, post as postAs } from "../helpers/workflow.js";

// Part 1 §19.2: which events must leave an audit_logs row.

const BASE = env.API_BASE_PATH;
const app = createApp();
const CSRF = { "X-Requested-With": "fetch" };
const COOKIE_NAME = env.REFRESH_COOKIE_NAME;
type Row = Record<string, unknown>;

/** Any 2xx; shows the body when a step fails. */
const ok = (res: request.Response): void => {
  if (res.status >= 300) throw new Error(`${res.status} ${res.text}`);
};
const login = (email: unknown, password: string) =>
  request(app).post(`${BASE}/auth/login`).send({ email, password });
const rows = (action: string) => db("audit_logs").where({ action }).orderBy("id");
const allActions = async (): Promise<Set<string>> =>
  new Set((await db("audit_logs").select("action")).map((r) => String(r.action)));

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("audit: login and logout", () => {
  it("records a successful login with the actor, ip and request id", async () => {
    const user = await createUserWithPassword({ role: "TransportInCharge" });
    const res = await login(user.email, PASSWORD);
    expect(res.status).toBe(200);

    const [row] = await rows("auth.login_succeeded");
    expect(row).toMatchObject({
      actor_user_id: user.id,
      actor_role: "TransportInCharge",
      entity_type: "user",
      entity_id: user.id,
    });
    expect(row.ip).toBeTruthy();
    expect(row.request_id).toBeTruthy();
    expect(await rows("auth.login_failed")).toHaveLength(0);
  });

  it("records an unknown email without an actor, and never the password", async () => {
    const res = await login("nobody@sust.edu", "super-secret-guess");
    expect(res.status).toBe(401);

    const [row] = await rows("auth.login_failed");
    expect(row).toMatchObject({ actor_user_id: null, entity_type: "user", entity_id: "unknown" });
    expect(row.after_json).toEqual({ email: "nobody@sust.edu", reason: "unknown_email" });
    expect(JSON.stringify(await db("audit_logs"))).not.toContain("super-secret-guess");
  });

  it("records wrong passwords, the lockout and the blocked attempt after it", async () => {
    const user = await createUserWithPassword();
    for (let i = 0; i < LOGIN_MAX_FAILED_ATTEMPTS; i += 1) {
      expect((await login(user.email, "wrong-password-1")).status).toBe(401);
      resetRateLimitStores(); // the per-email limiter is not what is under test
    }
    const blocked = await login(user.email, PASSWORD);
    expect(blocked.status).toBe(429);

    const failures = await rows("auth.login_failed");
    expect(failures.map((r) => r.after_json.reason)).toEqual([
      ...Array<string>(LOGIN_MAX_FAILED_ATTEMPTS).fill("wrong_password"),
      "account_locked",
    ]);
    expect(failures.every((r) => r.entity_id === user.id && r.actor_user_id === null)).toBe(true);
    expect(failures[LOGIN_MAX_FAILED_ATTEMPTS - 1]!.after_json.lockedOut).toBe(true);
    expect(failures[0]!.after_json.lockedOut).toBeUndefined();
    expect(await rows("auth.login_succeeded")).toHaveLength(0);
  });

  it("records a login attempt on a deactivated account", async () => {
    const user = await createUserWithPassword({ is_active: 0 });
    expect((await login(user.email, PASSWORD)).status).toBe(403);
    const [row] = await rows("auth.login_failed");
    expect(row.after_json.reason).toBe("account_deactivated");
    expect(row.entity_id).toBe(user.id);
  });

  it("records a logout, and nothing for a missing or unknown cookie", async () => {
    const user = await createUserWithPassword();
    const res = await login(user.email, PASSWORD);
    const cookie = (res.headers["set-cookie"] as unknown as string[])
      .find((c) => c.startsWith(`${COOKIE_NAME}=`))!
      .split(";")[0]!;

    await request(app).post(`${BASE}/auth/logout`).set(CSRF).expect(204);
    await request(app)
      .post(`${BASE}/auth/logout`)
      .set({ ...CSRF, Cookie: `${COOKIE_NAME}=garbage` })
      .expect(204);
    expect(await rows("auth.logout")).toHaveLength(0);

    await request(app)
      .post(`${BASE}/auth/logout`)
      .set({ ...CSRF, Cookie: cookie })
      .expect(204);
    const [row] = await rows("auth.logout");
    expect(row).toMatchObject({ actor_user_id: user.id, entity_id: user.id });
  });
});

describe("audit: passwords", () => {
  it("records a password change, without any password or hash", async () => {
    const user = await createUserWithPassword();
    const res = await request(app)
      .put(`${BASE}/me/password`)
      .set(bearer(user))
      .send({ currentPassword: PASSWORD, newPassword: "a-brand-new-password" });
    expect(res.status).toBe(204);

    const [row] = await rows("user.password_changed");
    expect(row).toMatchObject({ actor_user_id: user.id, entity_id: user.id });
    const text = JSON.stringify(await db("audit_logs"));
    expect(text).not.toContain("a-brand-new-password");
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain("argon2");
  });

  it("records nothing for a rejected change", async () => {
    const user = await createUserWithPassword();
    const res = await request(app)
      .put(`${BASE}/me/password`)
      .set(bearer(user))
      .send({ currentPassword: "not-the-password", newPassword: "a-brand-new-password" });
    expect(res.status).toBe(422);
    expect(await rows("user.password_changed")).toHaveLength(0);
  });

  it("records the first password chosen during onboarding", async () => {
    await seedDirectory();
    const user = await createFreshApplicant();
    const file = await createFileRow(user.id);
    await db("users").where({ id: user.id }).update({ signature_file_id: file.id });

    const res = await request(app).put(`${BASE}/me/profile`).set(bearer(user, "onboarding")).send({
      applicantProfile: "Teacher",
      fullName: "Dr. Rahim Uddin",
      mobile: "01711111111",
      department: "Computer Science and Engineering",
      designation: "Professor",
      password: "a-brand-new-password",
    });
    expect(res.status).toBe(200);

    const [row] = await rows("user.password_set");
    expect(row).toMatchObject({ actor_user_id: user.id, entity_id: user.id });
    expect(JSON.stringify(await db("audit_logs"))).not.toContain("a-brand-new-password");

    // A later profile edit sets no password, so it adds no such row.
    await request(app)
      .put(`${BASE}/me/profile`)
      .set(bearer(user))
      .send({ fullName: "Dr. Rahim U.", mobile: "01711111111" })
      .expect(200);
    expect(await rows("user.password_set")).toHaveLength(1);
  });
});

describe("audit: every event class of §19.2 leaves a row", () => {
  it("covers fleet, schedule and account administration", async () => {
    const admin = await createStaff("SuperAdmin");
    const as = (method: "post" | "patch" | "put" | "delete", path: string, body?: object) =>
      request(app)[method](`${BASE}${path}`).set(bearer(admin)).send(body);

    const vehicle = (
      await as("post", "/vehicles", { registrationNumber: "AUD-1", category: "Car" })
    ).body;
    await as("patch", `/vehicles/${vehicle.id}`, { category: "Jeep" }).expect(ok);
    await as("delete", `/vehicles/${vehicle.id}`).expect(ok);

    const driver = (await as("post", "/drivers", { name: "Audit Driver", designation: "Driver" }))
      .body;
    await as("patch", `/drivers/${driver.id}`, { name: "Audit Driver 2" }).expect(ok);
    await as("post", `/drivers/${driver.id}/deactivate`).expect(ok);
    await as("post", `/drivers/${driver.id}/activate`).expect(ok);
    await as("delete", `/drivers/${driver.id}`).expect(ok);

    const car = await createVehicle({ operational_status: "Active" });
    const offDay = (
      await as("post", "/off-days", { vehicleId: car.id, type: "Recurring", weekday: "Fri" })
    ).body;
    await as("patch", `/off-days/${offDay.id}`, { reason: "Service" }).expect(ok);
    await as("delete", `/off-days/${offDay.id}`).expect(ok);

    await as("put", `/transport-schedule/${car.id}`, { schedule: { Mon: "18:50" } }).expect(ok);
    await as("put", `/transport-schedule/${car.id}`, { schedule: { Mon: "17:00" } }).expect(ok);
    await as("delete", `/transport-schedule/${car.id}`).expect(ok);

    const created = (
      await as("post", "/users", {
        fullName: "New Staff",
        email: "new.staff@sust.edu",
        role: "TransportInCharge",
        password: "a-long-enough-password",
      })
    ).body;
    await as("patch", `/users/${created.id}`, { fullName: "New Staff 2" }).expect(ok);
    await as("patch", `/users/${created.id}`, { role: "TransportAdministrator" }).expect(ok);
    await as("patch", `/users/${created.id}`, { isActive: false }).expect(ok);
    const second = (
      await as("post", "/users", {
        fullName: "Other Admin",
        email: "other.admin@sust.edu",
        role: "SuperAdmin",
        password: "a-long-enough-password",
      })
    ).body;
    await as("delete", `/users/${second.id}`, { email: "other.admin@sust.edu" }).expect(ok);

    const actions = await allActions();
    for (const expected of [
      "vehicle.created",
      "vehicle.updated",
      "vehicle.deleted",
      "driver.created",
      "driver.updated",
      "driver.deactivated",
      "driver.activated",
      "driver.deleted",
      "off_day.created",
      "off_day.updated",
      "off_day.deleted",
      "transport_schedule.created",
      "transport_schedule.updated",
      "transport_schedule.deleted",
      "user.created",
      "user.updated",
      "user.role_changed",
      "user.deactivated",
      "user.deleted",
    ]) {
      expect(actions, expected).toContain(expected);
    }
  });

  it("covers the requisition journey: allocation, approval, slips, completion, mileage", async () => {
    const setup = await approvedRequisition(1, { requisitionType: "Personal", profile: "Teacher" });
    const tripId = setup.tripIds[0]!;
    const driverId = String((setup.vehicles[0] as Row).permanent_driver_id);

    await postAs(setup.ta, `/requisitions/${setup.id}/duty-slips`, { driverId }).expect(201);
    await postAs(setup.ta, `/requisitions/${setup.id}/duty-slips`, { driverId }).expect(201);
    await request(app)
      .get(`${BASE}/requisitions/${setup.id}/confirmation-slip`)
      .set(bearer(setup.applicant))
      .expect(200);
    await postAs(setup.tic, `/trips/${tripId}/complete`).expect(200);
    await postAs(setup.tic, `/trips/${tripId}/mileage`, { distanceKm: 12.5 }).expect(201);

    const actions = await allActions();
    for (const expected of [
      "requisition.created",
      "requisition.submitted",
      "allocation.assigned",
      "requisition.forwarded",
      "trip.approved",
      "slip.duty_generated",
      "slip.duty_regenerated",
      "slip.confirmation_generated",
      "trip.completed",
      "mileage.recorded",
    ]) {
      expect(actions, expected).toContain(expected);
    }
  });
});
