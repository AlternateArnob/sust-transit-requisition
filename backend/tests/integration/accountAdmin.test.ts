import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { hashPassword } from "../../src/services/password.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDirectoryPerson, createUser } from "../helpers/factories.js";
import { bearer, createFileRow, seedDirectory } from "../helpers/session.js";

// Directory D5.1: the Super Admin creates accounts with a typed password, and switches any account
// off or on by one rule.

const BASE = env.API_BASE_PATH;
const app = createApp();
const TYPED = "typed-by-the-admin-1";
const OWN = "chosen-by-the-person-2";

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  await seedDirectory();
});
afterAll(() => db.destroy());

const admin = () => createUser({ role: "SuperAdmin", is_verified: 1, full_name: "Root" });
const post = (as: Record<string, unknown>, path: string, body: object = {}) =>
  request(app).post(`${BASE}${path}`).set(bearer(as)).send(body);
const login = (email: unknown, password: string) =>
  request(app).post(`${BASE}/auth/login`).send({ email, password });

async function accountFor(person: Record<string, unknown>) {
  const root = await admin();
  const res = await post(root, `/directory/people/${person.id}/account`, { password: TYPED });
  return { root, res };
}

describe("POST /directory/people/:id/account", () => {
  it("creates a verified account linked to the person, flagged to change its password, and audits it", async () => {
    const person = await createDirectoryPerson();
    const { res } = await accountFor(person);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: person.email, isVerified: true, isActive: true });

    const row = await db("users").where({ email: person.email }).first();
    expect(row).toMatchObject({
      directory_person_id: person.id,
      is_verified: 1,
      created_by_admin: 1,
      must_change_password: 1,
      role: "Applicant",
    });
    const [audit] = await db("audit_logs").where({ action: "user.created" });
    expect(JSON.stringify(audit)).not.toContain(TYPED);
  });

  it("is refused for an inactive person, one who has an account, and a weak password", async () => {
    const inactive = await createDirectoryPerson({ is_active: 0 });
    const root = await admin();
    const refused = await post(root, `/directory/people/${inactive.id}/account`, {
      password: TYPED,
    });
    expect(refused.status).toBe(409);

    const person = await createDirectoryPerson();
    expect(
      (await post(root, `/directory/people/${person.id}/account`, { password: TYPED })).status,
    ).toBe(201);
    const again = await post(root, `/directory/people/${person.id}/account`, { password: TYPED });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ACCOUNT_EXISTS");

    const other = await createDirectoryPerson();
    const weak = await post(root, `/directory/people/${other.id}/account`, { password: "short" });
    expect(weak.status).toBe(422);
  });

  it("logs in without a code, but only to choose an own password; the typed one then stops working", async () => {
    const person = await createDirectoryPerson();
    await accountFor(person);
    const user = await db("users").where({ email: person.email }).first();

    const first = await login(person.email, TYPED);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ nextStep: "profile-setup" });
    expect(first.headers["set-cookie"]).toBeUndefined();
    const onboarding = { Authorization: `Bearer ${first.body.onboardingToken}` };
    // The onboarding token opens nothing but the profile routes.
    expect((await request(app).get(`${BASE}/requisitions`).set(onboarding)).status).toBe(403);

    const signature = await createFileRow(user.id);
    await db("users").where({ id: user.id }).update({ signature_file_id: signature.id });
    const same = await request(app)
      .put(`${BASE}/me/profile`)
      .set(onboarding)
      .send({ mobile: "01711111111", password: TYPED });
    expect(same.status).toBe(422);
    const none = await request(app)
      .put(`${BASE}/me/profile`)
      .set(onboarding)
      .send({ mobile: "01711111111" });
    expect(none.status).toBe(422);

    const done = await request(app)
      .put(`${BASE}/me/profile`)
      .set(onboarding)
      .send({ mobile: "01711111111", password: OWN });
    expect(done.status).toBe(200);

    expect((await login(person.email, TYPED)).status).toBe(401);
    const session = await login(person.email, OWN);
    expect(session.status).toBe(200);
    expect(session.body.accessToken).toBeTruthy();
  });

  it("is reactivated directly with the person, with no email code", async () => {
    const person = await createDirectoryPerson();
    const { root } = await accountFor(person);
    await post(root, `/directory/people/${person.id}/deactivate`, { confirm: true });
    await post(root, `/directory/people/${person.id}/reactivate`);

    const row = await db("users").where({ email: person.email }).first();
    expect(row).toMatchObject({ is_active: 1, account_state: "active" });
    expect((await login(person.email, TYPED)).body.nextStep).toBe("profile-setup");
  });
});

describe("POST /users/:id/deactivate and /activate", () => {
  async function activeAccount(overrides: Record<string, unknown> = {}) {
    const person = await createDirectoryPerson();
    const user = await createUser({
      email: person.email,
      directory_person_id: person.id,
      is_verified: 1,
      password_hash: await hashPassword(OWN),
      ...overrides,
    });
    return { person, user };
  }

  it("only reports without confirm, then ends authorities and every session with confirm", async () => {
    const { person, user } = await activeAccount();
    const root = await admin();
    await db("approval_authorities").insert({
      id: randomUUID(),
      person_id: person.id,
      authority_type: "DepartmentHead",
      unit_id: person.department_id,
    });
    const session = await login(user.email, OWN);
    const cookie = (session.headers["set-cookie"] as unknown as string[]).map(
      (c) => c.split(";")[0]!,
    );

    const preview = await post(root, `/users/${user.id}/deactivate`);
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ deactivated: false });
    expect(preview.body.authorities).toHaveLength(1);
    expect((await db("users").where({ id: user.id }).first()).is_active).toBe(1);

    const done = await post(root, `/users/${user.id}/deactivate`, { confirm: true });
    expect(done.body).toMatchObject({ deactivated: true });
    expect((await db("approval_authorities").first()).is_active).toBe(0);
    const me = await request(app)
      .get(`${BASE}/me`)
      .set({ Authorization: `Bearer ${session.body.accessToken}` });
    expect(me.status).toBe(401);
    const refresh = await request(app).post(`${BASE}/auth/refresh`).set("Cookie", cookie);
    expect(refresh.status).toBeGreaterThanOrEqual(401);
  });

  it("refuses to deactivate yourself", async () => {
    const root = await admin();
    await admin();
    const res = await post(root, `/users/${root.id}/deactivate`, { confirm: true });
    expect(res.status).toBe(403);
  });

  it("activating a self-registered account needs a new email code; an admin-created one does not", async () => {
    const root = await admin();
    const self = await activeAccount({ is_active: 0 });
    const made = await activeAccount({ is_active: 0, created_by_admin: 1 });

    await post(root, `/users/${self.user.id}/activate`);
    await post(root, `/users/${made.user.id}/activate`);
    expect(await db("users").where({ id: self.user.id }).first()).toMatchObject({
      is_active: 1,
      account_state: "reverification_required",
    });
    expect(await db("users").where({ id: made.user.id }).first()).toMatchObject({
      is_active: 1,
      account_state: "active",
    });
  });

  it("will not activate an account whose person is inactive", async () => {
    const root = await admin();
    const { person, user } = await activeAccount({ is_active: 0 });
    await db("directory_people").where({ id: person.id }).update({ is_active: 0 });
    const res = await post(root, `/users/${user.id}/activate`);
    expect(res.status).toBe(409);
  });

  it.each(["Applicant", "DepartmentHead", "TransportInCharge", "TransportAdministrator"])(
    "refuses a %s on every new route",
    async (role) => {
      const caller = await createUser({ role, is_verified: 1 });
      const id = randomUUID();
      for (const path of [
        `/users/${id}/deactivate`,
        `/users/${id}/activate`,
        `/directory/people/${id}/account`,
      ]) {
        expect((await post(caller, path, { password: TYPED })).status).toBe(403);
      }
    },
  );
});
