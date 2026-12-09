import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDesignation, createDirectoryPerson, createUnit } from "../helpers/factories.js";
import { createHead, createOnboardedUser, createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

// Directory management (Part 2 Step D2): units, designations and people. Fictional data only.

const BASE = `${env.API_BASE_PATH}/directory`;
const app = createApp();

type Row = Record<string, unknown>;
let admin: Row;
const as = (user: Row) => ({
  get: (path: string) => request(app).get(`${BASE}${path}`).set(bearer(user)),
  post: (path: string, body?: object) =>
    request(app).post(`${BASE}${path}`).set(bearer(user)).send(body),
  patch: (path: string, body?: object) =>
    request(app).patch(`${BASE}${path}`).set(bearer(user)).send(body),
});
const api = () => as(admin);

beforeEach(async () => {
  await truncateAll();
  admin = await createStaff("SuperAdmin");
});
afterAll(() => db.destroy());

const teacherBody = async (overrides: Row = {}) => ({
  email: "teacher01@sust.edu",
  fullName: "Teacher One",
  profile: "Teacher",
  departmentId: (await createUnit()).id,
  designationId: (await createDesignation()).id,
  ...overrides,
});

describe("units", () => {
  it("creates a department and an office, upper-cases the short code, and lists them", async () => {
    const dept = await api().post("/units", {
      kind: "Department",
      name: "Fiction Studies",
      shortCode: "fs",
      school: "School of Tales",
    });
    expect(dept.status).toBe(201);
    expect(dept.body).toMatchObject({
      kind: "Department",
      name: "Fiction Studies",
      shortCode: "FS",
      school: "School of Tales",
      isActive: true,
    });
    await api().post("/units", { kind: "Office", name: "Fiction Office" });

    const offices = await api().get("/units?kind=Office");
    expect(offices.body.data.map((u: Row) => u.name)).toEqual(["Fiction Office"]);
    const found = await api().get("/units?q=FS");
    expect(found.body.data.map((u: Row) => u.name)).toEqual(["Fiction Studies"]);
  });

  it("lets a department and an office share a name, but not two units of one kind", async () => {
    expect((await api().post("/units", { kind: "Department", name: "Same Name" })).status).toBe(
      201,
    );
    expect((await api().post("/units", { kind: "Office", name: "Same Name" })).status).toBe(201);
    const dup = await api().post("/units", { kind: "Department", name: "same name" });
    expect(dup.status).toBe(409);
  });

  it("refuses a short code another unit of the same kind already has, but not one of the other kind", async () => {
    await api().post("/units", { kind: "Department", name: "One", shortCode: "ONE" });
    const same = await api().post("/units", { kind: "Department", name: "Two", shortCode: "one" });
    expect(same.status).toBe(409);
    expect(same.body.error.message).toMatch(/short code/i);

    const other = await api().post("/units", { kind: "Office", name: "Two", shortCode: "one" });
    expect(other.status).toBe(201);
  });

  it("edits a unit and clears its short code with an empty string", async () => {
    const unit = await createUnit({ short_code: "OLD" });
    const res = await api().patch(`/units/${unit.id}`, {
      name: "Renamed",
      shortCode: "",
      school: "School X",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Renamed", school: "School X" });
    expect(res.body.shortCode).toBeUndefined();
  });

  it("answers 404 for an unknown unit", async () => {
    expect((await api().patch("/units/999999", { name: "x" })).status).toBe(404);
  });

  it("deactivates an unused unit, hides it from the public list, and reactivates it", async () => {
    const unit = await createUnit({ name: "Quiet Department" });
    const off = await api().patch(`/units/${unit.id}`, { isActive: false });
    expect(off.body.isActive).toBe(false);
    const publicList = await request(app).get(`${BASE}/departments`);
    expect(publicList.body.data).not.toContain("Quiet Department");
    expect((await api().patch(`/units/${unit.id}`, { isActive: true })).body.isActive).toBe(true);
  });

  it("refuses to deactivate a unit that active people or authorities use, and lists them", async () => {
    const person = await createDirectoryPerson({ full_name: "Teacher Busy" });
    const departmentId = person.department_id as number;
    const head = await createDirectoryPerson({
      full_name: "Head Busy",
      department_id: departmentId,
    });
    await db("approval_authorities").insert({
      id: randomUUID(),
      person_id: head.id,
      authority_type: "DepartmentHead",
      unit_id: departmentId,
      is_active: 1,
    });

    const res = await api().patch(`/units/${departmentId}`, { isActive: false });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("DIRECTORY_ITEM_IN_USE");
    expect(res.body.error.details.people.total).toBe(2);
    expect(res.body.error.details.people.items.map((p: Row) => p.fullName).sort()).toEqual([
      "Head Busy",
      "Teacher Busy",
    ]);
    expect(res.body.error.details.authorities.items[0]).toMatchObject({
      personName: "Head Busy",
      type: "DepartmentHead",
    });
    const still = await db("directory_units").where({ id: departmentId }).first();
    expect(still.is_active).toBe(1);

    // Once the people are inactive and the authority has ended, it can go.
    await db("directory_people").update({ is_active: 0 });
    await db("approval_authorities").update({ is_active: 0 });
    expect((await api().patch(`/units/${departmentId}`, { isActive: false })).status).toBe(200);
  });
});

describe("designations", () => {
  it("creates, lists, renames and rejects a duplicate", async () => {
    expect((await api().post("/designations", { name: "Reader" })).status).toBe(201);
    expect((await api().post("/designations", { name: "reader" })).status).toBe(409);
    const list = await api().get("/designations?q=read");
    expect(list.body.data).toHaveLength(1);
    const renamed = await api().patch(`/designations/${list.body.data[0].id}`, {
      name: "Senior Reader",
    });
    expect(renamed.body.name).toBe("Senior Reader");
  });

  it("refuses to deactivate a designation active people hold, and allows an unused one", async () => {
    const person = await createDirectoryPerson();
    const used = await api().patch(`/designations/${person.designation_id}`, { isActive: false });
    expect(used.status).toBe(409);
    expect(used.body.error.code).toBe("DIRECTORY_ITEM_IN_USE");
    expect(used.body.error.details.people.total).toBe(1);

    const spare = await createDesignation();
    expect(
      (await api().patch(`/designations/${spare.id}`, { isActive: false })).body.isActive,
    ).toBe(false);
  });
});

describe("people: creating", () => {
  it("creates a Teacher, a Student and an Officer with names in the response", async () => {
    const teacher = await api().post("/people", await teacherBody({ mobile: "01700000001" }));
    expect(teacher.status).toBe(201);
    expect(teacher.body).toMatchObject({
      profile: "Teacher",
      isActive: true,
      hasAccount: false,
      mobile: "01700000001",
    });
    expect(teacher.body.department.name).toMatch(/^Test Unit/);
    expect(teacher.body.designation.name).toMatch(/^Test Designation/);

    const student = await api().post("/people", {
      email: "Student01@Student.SUST.edu",
      fullName: "Student One",
      profile: "Student",
      departmentId: (await createUnit()).id,
      registrationNumber: " 2020331001 ",
    });
    expect(student.status).toBe(201);
    expect(student.body).toMatchObject({
      email: "student01@student.sust.edu",
      registrationNumber: "2020331001",
    });
    expect(student.body.designation).toBeUndefined();

    const officer = await api().post("/people", {
      email: "officer01@sust.edu",
      fullName: "Officer One",
      profile: "Officer",
      officeId: (await createUnit({ kind: "Office" })).id,
      designationId: (await createDesignation()).id,
    });
    expect(officer.status).toBe(201);
    expect(officer.body.office.name).toMatch(/^Test Unit/);
    expect(officer.body.department).toBeUndefined();
  });

  it.each([
    ["a gmail address", { email: "teacher01@gmail.com" }, "email"],
    ["a sub-domain", { email: "teacher01@cse.sust.edu" }, "email"],
    ["a student domain for a teacher", { email: "teacher01@student.sust.edu" }, "email"],
    ["no designation", { designationId: undefined }, "designationId"],
    ["a registration number on a teacher", { registrationNumber: "123" }, "registrationNumber"],
  ])("rejects a teacher with %s", async (_label, overrides, path) => {
    const res = await api().post("/people", await teacherBody(overrides));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details.map((d: Row) => d.path)).toContain(path);
    expect(await db("directory_people").count({ n: "*" }).first()).toMatchObject({ n: 0 });
  });

  it("rejects a student at the staff domain and a student without a registration number", async () => {
    const base = {
      fullName: "Student One",
      profile: "Student",
      departmentId: (await createUnit()).id,
    };
    const wrongDomain = await api().post("/people", {
      ...base,
      email: "student01@sust.edu",
      registrationNumber: "1",
    });
    expect(wrongDomain.body.error.details.map((d: Row) => d.path)).toEqual(["email"]);
    const noReg = await api().post("/people", { ...base, email: "student02@student.sust.edu" });
    expect(noReg.body.error.details.map((d: Row) => d.path)).toEqual(["registrationNumber"]);
  });

  it("rejects an unknown unit, an office used as a department, and an inactive unit", async () => {
    const office = await createUnit({ kind: "Office" });
    const inactive = await createUnit({ is_active: 0 });
    const paths = async (departmentId: unknown) =>
      (await api().post("/people", await teacherBody({ departmentId }))).body.error.details.map(
        (d: Row) => d.path,
      );
    expect(await paths(999999)).toEqual(["departmentId"]);
    expect(await paths(office.id)).toEqual(["departmentId"]);
    expect(await paths(inactive.id)).toEqual(["departmentId"]);
    const inactiveDesignation = await createDesignation({ is_active: 0 });
    const res = await api().post(
      "/people",
      await teacherBody({ designationId: inactiveDesignation.id }),
    );
    expect(res.body.error.details.map((d: Row) => d.path)).toEqual(["designationId"]);
  });

  it("refuses a second record with the same email (any letter case) or registration number", async () => {
    await api().post("/people", await teacherBody());
    const sameEmail = await api().post(
      "/people",
      await teacherBody({ email: "TEACHER01@sust.edu" }),
    );
    expect(sameEmail.status).toBe(409);
    expect(sameEmail.body.error.code).toBe("EMAIL_TAKEN");

    const unit = (await createUnit()).id;
    const student = (email: string) => ({
      email,
      fullName: "S",
      profile: "Student",
      departmentId: unit,
      registrationNumber: "R-1",
    });
    expect((await api().post("/people", student("a@student.sust.edu"))).status).toBe(201);
    const dupReg = await api().post("/people", student("b@student.sust.edu"));
    expect(dupReg.status).toBe(409);
    expect(dupReg.body.error.code).toBe("REGISTRATION_NUMBER_TAKEN");
  });

  it("rejects an unknown field", async () => {
    const res = await api().post("/people", await teacherBody({ isActive: false }));
    expect(res.status).toBe(422);
  });
});

describe("people: reading and editing", () => {
  it("lists with search, profile and unit filters and pages", async () => {
    const a = await createDirectoryPerson({ full_name: "Alpha Teacher" });
    await createDirectoryPerson({ profile: "Student", full_name: "Beta Student" });
    await createDirectoryPerson({ profile: "Officer", full_name: "Gamma Officer" });

    expect((await api().get("/people")).body.meta).toEqual({ page: 1, pageSize: 20, total: 3 });
    expect(
      (await api().get("/people?profile=Student")).body.data.map((p: Row) => p.fullName),
    ).toEqual(["Beta Student"]);
    expect((await api().get("/people?q=gamma")).body.data).toHaveLength(1);
    expect(
      (await api().get(`/people?unitId=${a.department_id}`)).body.data.map((p: Row) => p.fullName),
    ).toEqual(["Alpha Teacher"]);
    const page = await api().get("/people?page=2&pageSize=2");
    expect(page.body.data).toHaveLength(1);
    expect(page.body.meta.total).toBe(3);
    await db("directory_people").where({ id: a.id }).update({ is_active: 0 });
    expect((await api().get("/people?isActive=false")).body.data).toHaveLength(1);
  });

  it("shows hasAccount once an account is linked", async () => {
    const person = await createDirectoryPerson();
    expect((await api().get(`/people/${person.id}`)).body.hasAccount).toBe(false);
    const applicant = await createOnboardedUser();
    await db("users").where({ id: applicant.id }).update({ directory_person_id: person.id });
    expect((await api().get(`/people/${person.id}`)).body.hasAccount).toBe(true);
  });

  it("answers 404 for an unknown person and 422 for a malformed id", async () => {
    expect((await api().get(`/people/${randomUUID()}`)).status).toBe(404);
    expect((await api().get("/people/not-an-id")).status).toBe(422);
    expect((await api().patch(`/people/${randomUUID()}`, { fullName: "X" })).status).toBe(404);
  });

  it("edits the name, moves a teacher to another department, and clears the mobile", async () => {
    const person = await createDirectoryPerson({ mobile: "01700000009" });
    const other = await createUnit({ name: "Other Department" });
    const res = await api().patch(`/people/${person.id}`, {
      fullName: "New Name",
      departmentId: other.id,
      mobile: "",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ fullName: "New Name", email: person.email });
    expect(res.body.department.name).toBe("Other Department");
    expect(res.body.mobile).toBeUndefined();
  });

  it("cannot change the email", async () => {
    const person = await createDirectoryPerson();
    expect((await api().patch(`/people/${person.id}`, { email: "new@sust.edu" })).status).toBe(422);
  });

  it("keeps the rules on edit: a profile change needs the matching fields and a matching email", async () => {
    const teacher = await createDirectoryPerson();
    // Teacher -> Student: the email domain no longer fits, and a registration number is missing.
    const toStudent = await api().patch(`/people/${teacher.id}`, {
      profile: "Student",
      designationId: null,
    });
    expect(toStudent.status).toBe(422);
    expect(toStudent.body.error.details.map((d: Row) => d.path).sort()).toEqual([
      "email",
      "registrationNumber",
    ]);

    // Teacher -> Officer keeps the sust.edu email but must move to an office.
    const office = await createUnit({ kind: "Office" });
    const missingOffice = await api().patch(`/people/${teacher.id}`, { profile: "Officer" });
    expect(missingOffice.body.error.details.map((d: Row) => d.path)).toEqual([
      "departmentId",
      "officeId",
    ]);
    const ok = await api().patch(`/people/${teacher.id}`, {
      profile: "Officer",
      departmentId: null,
      officeId: office.id,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.office.id).toBe(office.id);
  });

  it("does not trip over a unit that was switched off after the person joined it", async () => {
    const person = await createDirectoryPerson();
    await db("directory_units").where({ id: person.department_id }).update({ is_active: 0 });
    const res = await api().patch(`/people/${person.id}`, { fullName: "Still Editable" });
    expect(res.status).toBe(200);
    const move = await api().patch(`/people/${person.id}`, {
      departmentId: (await createUnit({ is_active: 0 })).id,
    });
    expect(move.status).toBe(422);
  });

  it("refuses a registration number another student has", async () => {
    const a = await createDirectoryPerson({ profile: "Student" });
    const b = await createDirectoryPerson({ profile: "Student" });
    const res = await api().patch(`/people/${b.id}`, { registrationNumber: a.registration_number });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("REGISTRATION_NUMBER_TAKEN");
  });
});

/** mysql2 hands back a JSON column already parsed. */
const asJson = (value: unknown) =>
  (typeof value === "string" ? JSON.parse(value) : value) as Record<string, unknown>;

describe("audit", () => {
  it("records who changed what, without the phone number", async () => {
    const created = await api().post("/people", await teacherBody({ mobile: "01711111111" }));
    await api().patch(`/people/${created.body.id}`, { fullName: "Renamed" });
    await api().patch(`/people/${created.body.id}`, { fullName: "Renamed" }); // no change, no row
    const unit = await createUnit();
    await api().patch(`/units/${unit.id}`, { isActive: false });

    const rows = await db("audit_logs")
      .whereIn("entity_type", ["directory_person", "directory_unit"])
      .orderBy("id");
    expect(rows.map((r: Row) => r.action)).toEqual([
      "directory.person_created",
      "directory.person_updated",
      "directory.unit_deactivated",
    ]);
    expect(rows[0]).toMatchObject({
      actor_user_id: admin.id,
      actor_role: "SuperAdmin",
      entity_id: created.body.id,
    });
    expect(JSON.stringify(rows)).not.toContain("01711111111");
    expect(asJson(rows[1].before_json).fullName).toBe("Teacher One");
    expect(asJson(rows[1].after_json).fullName).toBe("Renamed");
  });
});

describe("who may call it", () => {
  const routes: Array<[string, string, () => object | undefined]> = [
    ["get", "/units", () => undefined],
    ["post", "/units", () => ({ kind: "Office", name: "Nope" })],
    ["patch", "/units/1", () => ({ name: "Nope" })],
    ["get", "/designations", () => undefined],
    ["post", "/designations", () => ({ name: "Nope" })],
    ["patch", "/designations/1", () => ({ name: "Nope" })],
    ["get", "/people", () => undefined],
    ["post", "/people", () => ({ email: "x@sust.edu", fullName: "X", profile: "Teacher" })],
    ["get", `/people/${randomUUID()}`, () => undefined],
    ["patch", `/people/${randomUUID()}`, () => ({ fullName: "Nope" })],
    ["delete", `/units/${randomUUID()}`, () => undefined],
    ["delete", `/designations/${randomUUID()}`, () => undefined],
    ["get", "/template.csv", () => undefined],
    ["post", "/import/preview", () => undefined],
    ["post", `/import/${randomUUID()}/confirm`, () => undefined],
  ];

  it.each(routes)("%s %s: only a Super Admin", async (method, path, body) => {
    const agent = request(app);
    const others = [
      await createOnboardedUser(),
      await createHead({ department: "Physics" }),
      await createStaff("TransportInCharge"),
      await createStaff("TransportAdministrator"),
    ];
    for (const user of others) {
      const res = await agent[method as "get"](`${BASE}${path}`).set(bearer(user)).send(body());
      expect(res.status, `${method} ${path} as ${String(user.role)}`).toBe(403);
    }
    const anonymous = await agent[method as "get"](`${BASE}${path}`).send(body());
    expect(anonymous.status).toBe(401);
  });

  it("keeps the two public name lists public", async () => {
    expect((await request(app).get(`${BASE}/departments`)).status).toBe(200);
    expect((await request(app).get(`${BASE}/offices`)).status).toBe(200);
  });
});
