import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { db, truncateAll } from "../helpers/db.js";
import { createRequisition, createUnit, createUser } from "../helpers/factories.js";
import { createHead, createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

// Directory D2.1: renaming a unit rewrites every stored copy of its name, so routing by name keeps
// working. Fictional data only.

const BASE = env.API_BASE_PATH;
const app = createApp();
type Row = Record<string, unknown>;

let admin: Row;
const rename = (unit: Row, name: string) =>
  request(app).patch(`${BASE}/directory/units/${unit.id}`).set(bearer(admin)).send({ name });
const inbox = async (head: Row) =>
  (await request(app).get(`${BASE}/recommender/inbox`).set(bearer(head))).body.data as unknown[];
const field = async (table: string, id: unknown, column: string) =>
  (await db(table).where({ id }).first())[column];

beforeEach(async () => {
  await truncateAll();
  admin = await createStaff("SuperAdmin");
});
afterAll(() => db.destroy());

describe("renaming a department", () => {
  it("keeps a Department Head's access to its requisitions and writes the counts to the audit row", async () => {
    const unit = await createUnit({ kind: "Department", name: "Physics" });
    const teacher = await createUser({ applicant_profile: "Teacher", department: "Physics" });
    const head = await createHead({ department: "Physics" });
    const requisition = await createRequisition(String(teacher.id), {
      applicant_profile: "Teacher",
      department: "Physics",
      status: "Pending Recommendation",
    });
    expect(await inbox(head)).toHaveLength(1);

    const res = await rename(unit, "Applied Physics");

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Applied Physics");
    expect(await inbox(head)).toHaveLength(1);
    expect(await field("users", teacher.id, "department")).toBe("Applied Physics");
    expect(await field("requisitions", requisition.id, "department")).toBe("Applied Physics");

    const audit = await db("audit_logs").where({ action: "directory.unit_renamed" }).first();
    expect(audit.before_json.name).toBe("Physics");
    expect(audit.after_json).toMatchObject({
      name: "Applied Physics",
      cascade: { users: 1, requisitions: 1 },
    });
  });

  it("refuses a name another unit of the same kind has, and changes nothing", async () => {
    const physics = await createUnit({ kind: "Department", name: "Physics" });
    await createUnit({ kind: "Department", name: "Chemistry" });
    const teacher = await createUser({ applicant_profile: "Teacher", department: "Physics" });

    const res = await rename(physics, "chemistry");

    expect(res.status).toBe(409);
    expect(await field("directory_units", physics.id, "name")).toBe("Physics");
    expect(await field("users", teacher.id, "department")).toBe("Physics");
  });
});

describe("renaming an office", () => {
  it("updates its officers, its office heads and their requisitions", async () => {
    const unit = await createUnit({ kind: "Office", name: "Registrar" });
    const officer = await createUser({ applicant_profile: "Officer", office: "Registrar" });
    const head = await createHead({ office: "Registrar" });
    const requisition = await createRequisition(String(officer.id), {
      applicant_profile: "Officer",
      department: "Registrar",
      status: "Pending Recommendation",
    });

    const res = await rename(unit, "Registrar Office");

    expect(res.status).toBe(200);
    expect(await field("users", officer.id, "office")).toBe("Registrar Office");
    expect(await field("requisitions", requisition.id, "department")).toBe("Registrar Office");
    expect(await inbox(head)).toHaveLength(1);
  });
});

describe("a department and an office with the same name (IICT)", () => {
  it("renaming one never touches the other's accounts, heads or requisitions", async () => {
    const department = await createUnit({ kind: "Department", name: "IICT" });
    const office = await createUnit({ kind: "Office", name: "IICT" });
    const teacher = await createUser({ applicant_profile: "Teacher", department: "IICT" });
    const officer = await createUser({ applicant_profile: "Officer", office: "IICT" });
    const departmentHead = await createHead({ department: "IICT" });
    const officeHead = await createHead({ office: "IICT" });
    const teacherRequisition = await createRequisition(String(teacher.id), {
      applicant_profile: "Teacher",
      department: "IICT",
      status: "Pending Recommendation",
    });
    const officerRequisition = await createRequisition(String(officer.id), {
      applicant_profile: "Officer",
      department: "IICT",
      status: "Pending Recommendation",
    });

    expect((await rename(department, "IICT Department")).status).toBe(200);

    expect(await field("users", teacher.id, "department")).toBe("IICT Department");
    // Heads follow their unit, not its name: each still sees only its own side's requisition.
    expect(await inbox(departmentHead)).toHaveLength(1);
    expect(await inbox(officeHead)).toHaveLength(1);
    expect(await field("requisitions", teacherRequisition.id, "department")).toBe(
      "IICT Department",
    );
    // The office is still called IICT everywhere.
    expect(await field("users", officer.id, "office")).toBe("IICT");
    expect(await field("requisitions", officerRequisition.id, "department")).toBe("IICT");

    expect((await rename(office, "IICT Office")).status).toBe(200);

    expect(await field("users", officer.id, "office")).toBe("IICT Office");
    expect(await inbox(officeHead)).toHaveLength(1);
    expect(await inbox(departmentHead)).toHaveLength(1);
    expect(await field("requisitions", officerRequisition.id, "department")).toBe("IICT Office");
    // ... and the department side is left as the first rename made it.
    expect(await field("requisitions", teacherRequisition.id, "department")).toBe(
      "IICT Department",
    );
    expect(await field("users", teacher.id, "department")).toBe("IICT Department");
  });
});
