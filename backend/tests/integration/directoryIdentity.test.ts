import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDirectoryPerson, createUnit, createUser } from "../helpers/factories.js";
import { bearer, createFileRow, seedDirectory } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

beforeEach(async () => {
  await truncateAll();
  await seedDirectory();
});

afterAll(async () => {
  await db.destroy();
});

/**
 * A directory person and the account linked to it. By default the account has finished setting up
 * (password, mobile, signature); `fresh` leaves out the password and mobile, as right after the
 * email code.
 */
async function linkedAccount(
  personOverrides: Record<string, unknown> = {},
  options: { fresh?: boolean } = {},
) {
  const person = await createDirectoryPerson({ full_name: "Dr. Rahim Uddin", ...personOverrides });
  const user = await createUser({
    email: person.email,
    directory_person_id: person.id,
    is_verified: 1,
    ...(options.fresh ? {} : { password_hash: "x", mobile: "01700000000" }),
  });
  const file = await createFileRow(user.id);
  await db("users").where({ id: user.id }).update({ signature_file_id: file.id });
  return { person, user };
}

const getMe = (user: Record<string, unknown>) => request(app).get(`${BASE}/me`).set(bearer(user));
const putProfile = (user: Record<string, unknown>, body: object) =>
  request(app).put(`${BASE}/me/profile`).set(bearer(user)).send(body);

describe("identity comes from the directory (D4.2)", () => {
  it("shows the live directory values, flagged as read-only, with nothing copied onto the account", async () => {
    const { person, user } = await linkedAccount();
    const department = await db("directory_units").where({ id: person.department_id }).first();

    const me = await getMe(user);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({
      identityFromDirectory: true,
      fullName: "Dr. Rahim Uddin",
      applicantProfile: "Teacher",
      department: department.name,
    });
    const stored = await db("users").where({ id: user.id }).first();
    expect([stored.full_name, stored.department, stored.applicant_profile]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("follows a rename in the directory on the very next request", async () => {
    const { person, user } = await linkedAccount();
    expect((await getMe(user)).body.fullName).toBe("Dr. Rahim Uddin");

    await db("directory_people").where({ id: person.id }).update({ full_name: "Dr. R. Uddin" });
    const newDepartment = await createUnit({ name: "Moved Department" });
    await db("directory_people")
      .where({ id: person.id })
      .update({ department_id: newDepartment.id });

    const me = await getMe(user);
    expect(me.body).toMatchObject({ fullName: "Dr. R. Uddin", department: "Moved Department" });
  });

  it("an account without a directory link keeps its own columns and has no flag", async () => {
    const legacy = await createUser({
      is_verified: 1,
      password_hash: "x",
      mobile: "01700000000",
      full_name: "Old Account",
      applicant_profile: "Teacher",
      department: "Physics",
      designation: "Professor",
    });
    const file = await createFileRow(legacy.id);
    await db("users").where({ id: legacy.id }).update({ signature_file_id: file.id });
    const me = await getMe(legacy);
    expect(me.body).toMatchObject({ fullName: "Old Account", department: "Physics" });
    expect(me.body).not.toHaveProperty("identityFromDirectory");
  });

  it("the Users list shows and searches the directory name of a linked account", async () => {
    const { person } = await linkedAccount({ full_name: "Zahir Directory Name" });
    const admin = await createUser({
      role: "SuperAdmin",
      is_verified: 1,
      full_name: "Root",
    });

    const list = await request(app).get(`${BASE}/users?q=Zahir`).set(bearer(admin));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({
      email: person.email,
      fullName: "Zahir Directory Name",
      identityFromDirectory: true,
    });
  });

  it("the Super Admin cannot rename a linked account here: its name is the university's record", async () => {
    const { user } = await linkedAccount();
    const admin = await createUser({ role: "SuperAdmin", is_verified: 1, full_name: "Root" });

    const res = await request(app)
      .patch(`${BASE}/users/${user.id}`)
      .set(bearer(admin))
      .send({ fullName: "Somebody Else" });
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual([
      { path: "fullName", message: "This comes from the university records." },
    ]);
  });
});

describe("profile setup takes only mobile and password (D4.3)", () => {
  it.each([
    ["fullName", "Another Name"],
    ["applicantProfile", "Student"],
    ["department", "Physics"],
    ["office", "Central Library"],
    ["designation", "Professor"],
    ["studentRegNumber", "2019331001"],
  ])("refuses %s with the university-records message", async (field, value) => {
    const { user } = await linkedAccount();
    const res = await putProfile(user, { mobile: "01711111111", [field]: value });
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual([
      { path: field, message: "This comes from the university records." },
    ]);
  });

  it("accepts a mobile number and the first password, and changes nothing about identity", async () => {
    const { user } = await linkedAccount({}, { fresh: true });
    const res = await putProfile(user, {
      mobile: "01711111111",
      password: "a-long-enough-password",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ mobile: "01711111111", fullName: "Dr. Rahim Uddin" });
    expect(res.body).not.toHaveProperty("nextStep");

    const stored = await db("users").where({ id: user.id }).first();
    expect(stored.password_hash).not.toBeNull();
    expect([stored.full_name, stored.department]).toEqual([null, null]);
  });

  it("still asks a linked applicant for a signature", async () => {
    const person = await createDirectoryPerson();
    const user = await createUser({
      email: person.email,
      directory_person_id: person.id,
      is_verified: 1,
    });
    const res = await putProfile(user, {
      mobile: "01711111111",
      password: "a-long-enough-password",
    });
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual([
      { path: "signature", message: "Signature is required." },
    ]);
  });

  it("leaves the system accounts as they were: name and mobile", async () => {
    const admin = await createUser({
      role: "SuperAdmin",
      is_verified: 1,
      password_hash: "x",
      full_name: "Root",
    });
    const res = await request(app)
      .put(`${BASE}/me/profile`)
      .set(bearer(admin))
      .send({ fullName: "Root Admin", mobile: "01799999999" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ fullName: "Root Admin", mobile: "01799999999" });
    expect(res.body).not.toHaveProperty("identityFromDirectory");

    const missingName = await request(app)
      .put(`${BASE}/me/profile`)
      .set(bearer(admin))
      .send({ mobile: "01799999999" });
    expect(missingName.status).toBe(422);
  });
});
