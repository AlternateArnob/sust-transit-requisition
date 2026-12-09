import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDirectoryPerson, createUnit, createUser } from "../helpers/factories.js";
import {
  createHead,
  createOnboardedUser,
  createStaff,
  makeHead,
  officialTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

// Directory D6: who may recommend for which unit comes from approval authorities that a Super Admin
// assigns and revokes, not from a match of department names.

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const send = (method: "get" | "post", user: Row, path: string, body?: object) =>
  request(app)[method](`${BASE}${path}`).set(bearer(user)).send(body);
const assign = (as: Row, body: object) => send("post", as, "/directory/authorities", body);
const revoke = (as: Row, id: unknown) => send("post", as, `/directory/authorities/${id}/revoke`);
const roleOf = async (user: Row) => (await db("users").where({ id: user.id }).first()).role;
const auditRows = (action: string) => db("audit_logs").where({ action });

/** An account linked to a directory person, as registration leaves it. */
const accountOf = (person: Row, overrides: Row = {}) =>
  createUser({
    email: person.email,
    directory_person_id: person.id,
    is_verified: 1,
    role: "Applicant",
    ...overrides,
  });

const officialBody = () =>
  submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] });
const create = async (user: Row, body: object = officialBody()) =>
  (await request(app).post(`${BASE}/requisitions`).set(bearer(user)).send(body)).body;
const act = (user: Row, id: string, action: string) =>
  request(app).post(`${BASE}/requisitions/${id}/${action}`).set(bearer(user)).send({});
const inbox = async (user: Row): Promise<string[]> =>
  (await request(app).get(`${BASE}/recommender/inbox`).set(bearer(user))).body.data.map(
    (r: { id: string }) => r.id,
  );

let admin: Row;
beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  admin = await createStaff("SuperAdmin");
});
afterAll(() => db.destroy());

describe("POST /directory/authorities", () => {
  it("gives a department authority, makes the account a Department Head and audits it", async () => {
    const person = await createDirectoryPerson();
    const account = await accountOf(person);

    const res = await assign(admin, { personId: person.id, unitId: person.department_id });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: "DepartmentHead",
      isActive: true,
      person: { id: person.id },
      unit: { id: person.department_id, kind: "Department" },
      createdBy: admin.email,
    });
    expect(await roleOf(account)).toBe("DepartmentHead");
    const [row] = await auditRows("directory.authority_assigned");
    expect(row.after_json).toMatchObject({
      type: "DepartmentHead",
      confirmedOutsideOwnUnit: false,
      roleChange: { before: "Applicant", after: "DepartmentHead" },
    });
  });

  it("gives an office authority to an officer (the type follows the unit)", async () => {
    const officer = await createDirectoryPerson({ profile: "Officer" });
    await accountOf(officer);
    const res = await assign(admin, { personId: officer.id, unitId: officer.office_id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: "OfficeHead", unit: { kind: "Office" } });
  });

  it("refuses to give authority to yourself", async () => {
    const person = await createDirectoryPerson();
    const self = await accountOf(person, { role: "SuperAdmin" });
    const res = await assign(self, { personId: person.id, unitId: person.department_id });
    expect(res.status).toBe(403);
    expect(await db("approval_authorities")).toHaveLength(0);
  });

  it("asks for confirmation when the unit is not the person's own, then accepts it", async () => {
    const person = await createDirectoryPerson();
    const account = await accountOf(person);
    const other = await createUnit({ kind: "Department" });

    const first = await assign(admin, { personId: person.id, unitId: other.id });
    expect(first.status).toBe(409);
    expect(first.body.error.code).toBe("SCOPE_CONFIRMATION_REQUIRED");
    expect(await db("approval_authorities")).toHaveLength(0);
    expect(await roleOf(account)).toBe("Applicant");

    const confirmed = await assign(admin, {
      personId: person.id,
      unitId: other.id,
      confirmScope: true,
    });
    expect(confirmed.status).toBe(201);
    const [row] = await auditRows("directory.authority_assigned");
    expect(row.after_json).toMatchObject({ confirmedOutsideOwnUnit: true });
  });

  it("refuses a duplicate active authority, an inactive person or unit, and unknown ids", async () => {
    const person = await createDirectoryPerson();
    const body = { personId: person.id, unitId: person.department_id };
    expect((await assign(admin, body)).status).toBe(201);
    expect((await assign(admin, body)).status).toBe(409);

    const gone = await createDirectoryPerson({ is_active: 0 });
    expect((await assign(admin, { personId: gone.id, unitId: gone.department_id })).status).toBe(
      409,
    );

    const dormant = await createUnit({ is_active: 0 });
    const other = await createDirectoryPerson();
    expect(
      (await assign(admin, { personId: other.id, unitId: dormant.id, confirmScope: true })).status,
    ).toBe(409);

    expect(
      (await assign(admin, { personId: randomUUID(), unitId: person.department_id })).status,
    ).toBe(404);
    expect((await assign(admin, { personId: person.id, unitId: 999999 })).status).toBe(404);
    expect(await db("approval_authorities")).toHaveLength(1);
  });

  it("leaves a Transport account's role alone", async () => {
    const person = await createDirectoryPerson();
    const staff = await accountOf(person, { role: "TransportInCharge" });
    const res = await assign(admin, { personId: person.id, unitId: person.department_id });
    expect(res.status).toBe(201);
    expect(await roleOf(staff)).toBe("TransportInCharge");
    expect((await revoke(admin, res.body.id)).status).toBe(200);
    expect(await roleOf(staff)).toBe("TransportInCharge");
  });
});

describe("POST /directory/authorities/:id/revoke", () => {
  it("ends the authority, keeps the row as history and returns the role to Applicant", async () => {
    const person = await createDirectoryPerson();
    const account = await accountOf(person);
    const created = await assign(admin, { personId: person.id, unitId: person.department_id });

    const res = await revoke(admin, created.body.id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ isActive: false, revokedBy: admin.email });
    expect(res.body.revokedAt).toEqual(expect.any(String));
    expect(await roleOf(account)).toBe("Applicant");
    expect(await db("approval_authorities")).toHaveLength(1);
    const [row] = await auditRows("directory.authority_revoked");
    expect(row.after_json).toMatchObject({ roleChange: { before: "DepartmentHead" } });

    expect((await revoke(admin, created.body.id)).status).toBe(409);
    expect((await revoke(admin, randomUUID())).status).toBe(404);
  });

  it("keeps the Department Head role while another authority is left", async () => {
    const person = await createDirectoryPerson();
    const account = await accountOf(person);
    const extra = await createUnit({ kind: "Department" });
    const a = await assign(admin, { personId: person.id, unitId: person.department_id });
    await assign(admin, { personId: person.id, unitId: extra.id, confirmScope: true });

    expect((await revoke(admin, a.body.id)).status).toBe(200);
    expect(await roleOf(account)).toBe("DepartmentHead");
  });
});

describe("GET /directory/authorities", () => {
  it("lists with history and filters by person, unit and active state", async () => {
    const one = await createDirectoryPerson();
    const two = await createDirectoryPerson();
    const ended = await assign(admin, { personId: one.id, unitId: one.department_id });
    await revoke(admin, ended.body.id);
    await assign(admin, { personId: two.id, unitId: two.department_id });

    const all = await send("get", admin, "/directory/authorities");
    expect(all.body.data).toHaveLength(2);
    expect(all.body.meta.total).toBe(2);

    const revoked = await send("get", admin, "/directory/authorities?isActive=false");
    expect(revoked.body.data.map((a: { id: string }) => a.id)).toEqual([ended.body.id]);
    const ofTwo = await send("get", admin, `/directory/authorities?personId=${two.id}`);
    expect(ofTwo.body.data).toHaveLength(1);
    const ofUnit = await send("get", admin, `/directory/authorities?unitId=${one.department_id}`);
    expect(ofUnit.body.data[0]).toMatchObject({ isActive: false, revokedBy: admin.email });
  });
});

describe("access", () => {
  it("is for the Super Admin only", async () => {
    const person = await createDirectoryPerson();
    const created = await assign(admin, { personId: person.id, unitId: person.department_id });
    const others = [
      await createHead({ department: "Physics" }),
      await createOnboardedUser("Teacher"),
      await createStaff("TransportAdministrator"),
    ];
    const before = await db("approval_authorities").where({ is_active: 1 });
    for (const user of others) {
      expect((await send("get", user, "/directory/authorities")).status).toBe(403);
      expect(
        (await assign(user, { personId: person.id, unitId: person.department_id })).status,
      ).toBe(403);
      expect((await revoke(user, created.body.id)).status).toBe(403);
    }
    expect(await db("approval_authorities").where({ is_active: 1 })).toHaveLength(before.length);
  });
});

describe("a head acts through the authority on the unit, not through a department name", () => {
  it("a head of another department cannot recommend or see an IICT requisition", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    const requisition = await create(teacher);
    expect(requisition.status).toBe("Pending Recommendation");

    const cseHead = await createHead({ department: "Computer Science and Engineering" });
    expect(await inbox(cseHead)).toEqual([]);
    expect((await act(cseHead, requisition.id, "recommend")).status).toBe(404);
    expect(
      (await request(app).get(`${BASE}/requisitions/${requisition.id}`).set(bearer(cseHead)))
        .status,
    ).toBe(404);

    const iictHead = await createHead({ department: "IICT" });
    expect(await inbox(iictHead)).toEqual([requisition.id]);
    expect((await act(iictHead, requisition.id, "recommend")).status).toBe(200);
  });

  it("a head whose authority was revoked is refused", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    const requisition = await create(teacher);
    const head = await createHead({ department: "IICT" });
    expect(await inbox(head)).toEqual([requisition.id]);

    const authority = await db("approval_authorities").first();
    expect((await revoke(admin, authority.id)).status).toBe(200);

    // The last authority is gone, so the account is an Applicant again.
    expect(await roleOf(head)).toBe("Applicant");
    expect((await act(head, requisition.id, "recommend")).status).toBe(403);
    expect((await request(app).get(`${BASE}/recommender/inbox`).set(bearer(head))).status).toBe(
      403,
    );
  });

  it("losing one authority loses that unit only", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    await createUnit({ kind: "Office", name: "IICT" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    const officer = await createOnboardedUser("Officer", { office: "IICT" });
    const forTeacher = await create(teacher);
    const forOfficer = await create(officer);
    const head = await createHead({ department: "IICT", office: "IICT" });

    const office = await db("approval_authorities").where({ authority_type: "OfficeHead" }).first();
    expect((await revoke(admin, office.id)).status).toBe(200);

    expect(await roleOf(head)).toBe("DepartmentHead");
    expect((await act(head, forOfficer.id, "recommend")).status).toBe(404);
    expect((await act(head, forTeacher.id, "recommend")).status).toBe(200);
  });

  it("one account holding both IICT authorities acts on both, and skips recommendation on its own", async () => {
    const department = await createUnit({ kind: "Department", name: "IICT" });
    const office = await createUnit({ kind: "Office", name: "IICT" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    const officer = await createOnboardedUser("Officer", { office: "IICT" });
    const forTeacher = await create(teacher);
    const forOfficer = await create(officer);

    const head = await makeHead(await createOnboardedUser("Teacher", { department: "IICT" }), {
      department: "IICT",
    });
    await db("approval_authorities").insert({
      id: randomUUID(),
      person_id: head.directory_person_id,
      authority_type: "OfficeHead",
      unit_id: office.id,
    });
    expect(department.id).not.toBe(office.id);

    expect((await inbox(head)).sort()).toEqual([forTeacher.id, forOfficer.id].sort());
    expect((await act(head, forTeacher.id, "recommend")).status).toBe(200);
    expect((await act(head, forOfficer.id, "recommend")).status).toBe(200);

    const own = await create(head);
    expect(own.status).toBe("Pending on Transport Office");
    expect(await inbox(head)).toEqual([]);
  });
});
