import { randomUUID } from "node:crypto";
import type { Transporter } from "nodemailer";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { hashPassword } from "../../src/services/password.js";
import { setMailTransport } from "../../src/services/mailer.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDirectoryPerson, createRequisition, createUser } from "../helpers/factories.js";
import { bearer, createFileRow, seedDirectory } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();
const PASSWORD = "correct-horse-battery";

const sendMail = vi.fn(async (_mail: { text: string }) => ({}));
const lastCode = (): string => {
  const text = sendMail.mock.calls.at(-1)?.[0].text ?? "";
  const match = /code is (\d+)/.exec(text);
  if (!match) throw new Error("No code in the captured email");
  return match[1] as string;
};

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  sendMail.mockClear();
  setMailTransport({ sendMail } as unknown as Transporter);
  await seedDirectory();
});

afterAll(async () => {
  setMailTransport(undefined);
  await db.destroy();
});

/** A person, their finished account (password, mobile, signature) and a Super Admin. */
async function setup() {
  const person = await createDirectoryPerson({ full_name: "Dr. Old Holder" });
  const user = await createUser({
    email: person.email,
    directory_person_id: person.id,
    is_verified: 1,
    password_hash: await hashPassword(PASSWORD),
    mobile: "01700000000",
  });
  const signature = await createFileRow(user.id);
  await db("users").where({ id: user.id }).update({ signature_file_id: signature.id });
  const admin = await createUser({ role: "SuperAdmin", is_verified: 1, full_name: "Root" });
  return { person, user, signature, admin };
}

const post = (admin: Record<string, unknown>, path: string, body: object = {}) =>
  request(app).post(`${BASE}${path}`).set(bearer(admin)).send(body);

/** A real login: the access token and the refresh cookie the browser would hold. */
async function logIn(email: unknown) {
  const res = await request(app).post(`${BASE}/auth/login`).send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return {
    token: res.body.accessToken as string,
    cookie: (res.headers["set-cookie"] as unknown as string[]).map((c) => c.split(";")[0]!),
  };
}
const me = (token: string) =>
  request(app)
    .get(`${BASE}/me`)
    .set({ Authorization: `Bearer ${token}` });
const refresh = (cookie: string[]) =>
  request(app).post(`${BASE}/auth/refresh`).set("Cookie", cookie);

describe("deactivating a person (D5)", () => {
  it("only reports without confirm: authorities and waiting requisitions, nothing changed", async () => {
    const { person, user, admin } = await setup();
    const unit = await db("directory_units").where({ id: person.department_id }).first();
    await db("approval_authorities").insert({
      id: randomUUID(),
      person_id: person.id,
      authority_type: "DepartmentHead",
      unit_id: unit.id,
    });
    const other = await createUser();
    const waiting = await createRequisition(other.id as string, {
      status: "Pending Recommendation",
      department: unit.name,
    });
    await createRequisition(other.id as string, { status: "Approved", department: unit.name });

    const res = await post(admin, `/directory/people/${person.id}/deactivate`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      deactivated: false,
      hasAccount: true,
      authorities: [{ type: "DepartmentHead", unit: { id: unit.id, name: unit.name } }],
      waitingRequisitions: { total: 1, sample: [{ id: waiting.id }] },
    });
    expect((await db("directory_people").where({ id: person.id }).first()).is_active).toBe(1);
    expect((await db("users").where({ id: user.id }).first()).is_active).toBe(1);
    expect((await db("approval_authorities").first()).is_active).toBe(1);
  });

  it("with confirm it ends the authorities and the account, and old tokens stop working at once", async () => {
    const { person, user, admin } = await setup();
    await db("approval_authorities").insert({
      id: randomUUID(),
      person_id: person.id,
      authority_type: "DepartmentHead",
      unit_id: person.department_id,
    });
    const session = await logIn(user.email);
    expect((await me(session.token)).status).toBe(200);

    const res = await post(admin, `/directory/people/${person.id}/deactivate`, { confirm: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ deactivated: true, person: { isActive: false } });

    expect((await me(session.token)).status).toBe(401);
    expect((await refresh(session.cookie)).status).toBeGreaterThanOrEqual(401);
    const authority = await db("approval_authorities").first();
    expect(authority.is_active).toBe(0);
    expect(authority.revoked_by).toBe(admin.id);
    expect((await db("users").where({ id: user.id }).first()).is_active).toBe(0);
    expect(await db("audit_logs").where({ action: "directory.person_deactivated" })).toHaveLength(
      1,
    );

    const again = await post(admin, `/directory/people/${person.id}/deactivate`, { confirm: true });
    expect(again.status).toBe(409);
  });
});

describe("reactivating a person (D5)", () => {
  it("needs an email code before access returns, and keeps password and signature", async () => {
    const { person, user, signature, admin } = await setup();
    await post(admin, `/directory/people/${person.id}/deactivate`, { confirm: true });

    const res = await post(admin, `/directory/people/${person.id}/reactivate`);
    expect(res.status).toBe(200);
    expect(res.body.isActive).toBe(true);
    const row = await db("users").where({ id: user.id }).first();
    expect(row).toMatchObject({ is_active: 1, account_state: "reverification_required" });
    expect(row.password_hash).not.toBeNull();
    expect(row.signature_file_id).toBe(signature.id);

    // The right password is not enough: a code is sent instead of a session.
    const login = await request(app)
      .post(`${BASE}/auth/login`)
      .send({ email: user.email, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body).toMatchObject({ nextStep: "otp" });
    expect(login.body).not.toHaveProperty("accessToken");

    const verified = await request(app)
      .post(`${BASE}/auth/otp/verify`)
      .send({ email: user.email, code: lastCode() });
    expect(verified.status).toBe(200);
    expect((await db("users").where({ id: user.id }).first()).account_state).toBe("active");

    // Now the same password gives a normal session, and nothing had to be set up again.
    const session = await logIn(user.email);
    expect((await me(session.token)).body).not.toHaveProperty("nextStep");
  });
});

describe("resetting an account (D5)", () => {
  it("gives the mailbox to a new holder: credentials cleared, sessions ended, authorities and history kept", async () => {
    const { person, user, signature, admin } = await setup();
    await db("approval_authorities").insert({
      id: randomUUID(),
      person_id: person.id,
      authority_type: "DepartmentHead",
      unit_id: person.department_id,
    });
    const old = await createRequisition(user.id as string, {
      requester_name: "Dr. Old Holder",
      requester_signature_file_id: signature.id,
    });
    const session = await logIn(user.email);

    const res = await post(admin, `/directory/people/${person.id}/reset-account`, {
      fullName: "Dr. New Holder",
      mobile: "01811111111",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      accountReset: true,
      person: { fullName: "Dr. New Holder", mobile: "01811111111" },
    });

    // Old sessions are dead; the account has no password, signature or mobile and is unverified.
    expect((await me(session.token)).status).toBe(401);
    expect((await refresh(session.cookie)).status).toBeGreaterThanOrEqual(401);
    const row = await db("users").where({ id: user.id }).first();
    expect(row).toMatchObject({
      password_hash: null,
      signature_file_id: null,
      mobile: null,
      is_verified: 0,
      account_state: "reset_pending",
    });

    // Authorities stay with the person; what the old holder signed and filed stays as it was.
    expect((await db("approval_authorities").first()).is_active).toBe(1);
    expect(await db("files").where({ id: signature.id }).first()).toBeDefined();
    expect(await db("requisitions").where({ id: old.id }).first()).toMatchObject({
      requester_name: "Dr. Old Holder",
      requester_signature_file_id: signature.id,
    });

    // The new holder starts from an email code, then sets up the account and sees their own name.
    const login = await request(app)
      .post(`${BASE}/auth/login`)
      .send({ email: user.email, password: PASSWORD });
    expect(login.body).toMatchObject({ nextStep: "otp" });
    const verified = await request(app)
      .post(`${BASE}/auth/otp/verify`)
      .send({ email: user.email, code: lastCode() });
    expect(verified.status).toBe(200);
    const onboarding = { Authorization: `Bearer ${verified.body.onboardingToken}` };
    const start = await request(app).get(`${BASE}/auth/me`).set(onboarding);
    expect(start.body).toMatchObject({ fullName: "Dr. New Holder", nextStep: "profile-setup" });
    expect((await db("users").where({ id: user.id }).first()).account_state).toBe("active");
  });

  it("asks for the new registration number of a Student, and refuses an inactive person", async () => {
    const { admin } = await setup();
    const student = await createDirectoryPerson({
      profile: "Student",
      registration_number: "2019331001",
    });
    const missing = await post(admin, `/directory/people/${student.id}/reset-account`, {
      fullName: "New Student",
    });
    expect(missing.status).toBe(422);
    expect(missing.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: "registrationNumber" })]),
    );

    await post(admin, `/directory/people/${student.id}/deactivate`, { confirm: true });
    const inactive = await post(admin, `/directory/people/${student.id}/reset-account`, {
      fullName: "New Student",
      registrationNumber: "2020331002",
    });
    expect(inactive.status).toBe(409);
  });
});
