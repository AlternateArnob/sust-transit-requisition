import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { db, truncateAll } from "../helpers/db.js";
import {
  createDesignation,
  createDirectoryPerson,
  createRequisition,
  createUnit,
  createUser,
} from "../helpers/factories.js";
import { createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

// Deleting a department, office or designation (Plan E3). Fictional data only.

const BASE = `${env.API_BASE_PATH}/directory`;
const app = createApp();

type Row = Record<string, unknown>;
let admin: Row;

beforeEach(async () => {
  await truncateAll();
  admin = await createStaff("SuperAdmin");
});
afterAll(() => db.destroy());

const remove = (path: string) => request(app).delete(`${BASE}${path}`).set(bearer(admin));
const move = (personId: unknown, body: object) =>
  request(app)
    .patch(`${BASE}/people/${String(personId)}`)
    .set(bearer(admin))
    .send(body);

const authority = (personId: unknown, unitId: unknown, isActive = 1) =>
  db("approval_authorities").insert({
    id: randomUUID(),
    person_id: personId,
    authority_type: "DepartmentHead",
    unit_id: unitId,
    is_active: isActive,
  });

describe("deleting a department or office", () => {
  it.each([
    ["Department", "department"],
    ["Office", "office"],
  ])("deletes an unused %s and writes one audit row", async (kind) => {
    const unit = await createUnit({ kind, name: `Spare ${kind}` });
    expect((await remove(`/units/${String(unit.id)}`)).status).toBe(204);
    expect(await db("directory_units").where({ id: unit.id })).toHaveLength(0);
    const log = await db("audit_logs").where({ action: "directory.unit_deleted" });
    expect(log).toHaveLength(1);
  });

  it("refuses while people are filed under it, names them, and works once they are moved", async () => {
    const dept = await createUnit({ name: "Busy Studies" });
    const other = await createUnit({ name: "Quiet Studies" });
    const first = await createDirectoryPerson({
      email: "a@sust.edu",
      full_name: "Anna A",
      department_id: dept.id,
    });
    await createDirectoryPerson({
      email: "b@sust.edu",
      full_name: "Bela B",
      department_id: dept.id,
      is_active: 0,
    });
    await createUser({ email: "a@sust.edu", directory_person_id: first.id });

    const refused = await remove(`/units/${String(dept.id)}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("DIRECTORY_ITEM_IN_USE");
    expect(refused.body.error.message).toBe(
      "This department has 2 people. Move them to another department first, then delete it.",
    );
    expect(refused.body.error.details.people.items).toEqual([
      { id: first.id, fullName: "Anna A", email: "a@sust.edu" },
      expect.objectContaining({ fullName: "Bela B", email: "b@sust.edu" }),
    ]);
    expect(refused.body.error.details.accounts.total).toBe(1);
    expect(await db("directory_units").where({ id: dept.id })).toHaveLength(1);

    for (const person of await db("directory_people").where({ department_id: dept.id })) {
      expect((await move(person.id, { departmentId: other.id })).status).toBe(200);
    }
    expect((await remove(`/units/${String(dept.id)}`)).status).toBe(204);
  });

  it("refuses while an authority is held on it, and for good once the authority has ended", async () => {
    const dept = await createUnit({ name: "Headed Studies" });
    // The head is filed under another department, so only the authority points at this one.
    const head = await createDirectoryPerson();
    await authority(head.id, dept.id);

    const active = await remove(`/units/${String(dept.id)}`);
    expect(active.status).toBe(409);
    expect(active.body.error.details.authorities.total).toBe(1);

    await db("approval_authorities").update({ is_active: 0 });
    const ended = await remove(`/units/${String(dept.id)}`);
    expect(ended.status).toBe(409);
    expect(ended.body.error.message).toContain("Deactivate it instead");
  });

  it("refuses for good when a requisition was routed to it", async () => {
    const dept = await createUnit({ name: "Old Studies" });
    const requester = await createUser();
    await createRequisition(requester.id as string, { routing_unit_id: dept.id });
    const res = await remove(`/units/${String(dept.id)}`);
    expect(res.status).toBe(409);
    expect(res.body.error.details.requisitions.total).toBe(1);
    expect(res.body.error.message).toBe(
      "Old records (requisitions or ended approval authorities) refer to this department, so it cannot be deleted. Deactivate it instead.",
    );
  });

  it("answers 404 for an unknown id", async () => {
    expect((await remove("/units/999999")).status).toBe(404);
  });
});

describe("deleting a designation", () => {
  it("deletes an unused one and writes one audit row", async () => {
    const designation = await createDesignation({ name: "Spare Title" });
    expect((await remove(`/designations/${String(designation.id)}`)).status).toBe(204);
    expect(await db("designations").where({ id: designation.id })).toHaveLength(0);
    expect(await db("audit_logs").where({ action: "directory.designation_deleted" })).toHaveLength(
      1,
    );
  });

  it("refuses while someone has it, and works once they are changed", async () => {
    const used = await createDesignation({ name: "Used Title" });
    const other = await createDesignation({ name: "Other Title" });
    const person = await createDirectoryPerson({ designation_id: used.id, full_name: "Cara C" });

    const refused = await remove(`/designations/${String(used.id)}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("DIRECTORY_ITEM_IN_USE");
    expect(refused.body.error.message).toBe(
      "This designation has 1 person. Change their designation first, then delete it.",
    );
    expect(refused.body.error.details.people.items[0]).toMatchObject({ fullName: "Cara C" });

    expect((await move(person.id, { designationId: other.id })).status).toBe(200);
    expect((await remove(`/designations/${String(used.id)}`)).status).toBe(204);
  });

  it("answers 404 for an unknown id", async () => {
    expect((await remove("/designations/999999")).status).toBe(404);
  });
});
