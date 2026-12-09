import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { IMPORT_COLUMNS } from "../../src/domain/directoryImport.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { audit } from "../../src/services/audit.js";
import { db, truncateAll } from "../helpers/db.js";
import {
  createDirectoryPerson,
  createDesignation,
  createUnit,
  createUser,
} from "../helpers/factories.js";
import { createStaff } from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

// Directory CSV import (Part 2 Step D3). Fictional data only.

const BASE = `${env.API_BASE_PATH}/directory`;
const app = createApp();
const HEADER = IMPORT_COLUMNS.join(",");

type Row = Record<string, unknown>;
let admin: Row;
let dept: Row;
let lecturer: Row;

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  admin = await createStaff("SuperAdmin");
  dept = await createUnit({ name: "Fiction Studies", short_code: "FS" });
  await createUnit({ kind: "Office", name: "Fiction Office", short_code: "FO" });
  lecturer = await createDesignation({ name: "Lecturer" });
});
afterAll(() => db.destroy());

const csv = (...lines: string[]) => [HEADER, ...lines].join("\n");

function upload(content: string | Buffer, options: { type?: string; as?: Row } = {}): request.Test {
  return request(app)
    .post(`${BASE}/import/preview`)
    .set(bearer(options.as ?? admin))
    .attach("file", Buffer.isBuffer(content) ? content : Buffer.from(content), {
      filename: "people.csv",
      contentType: options.type ?? "text/csv",
    });
}

const confirm = (batchId: string) =>
  request(app).post(`${BASE}/import/${batchId}/confirm`).set(bearer(admin));

const peopleCount = async () => Number((await db("directory_people").count({ n: "*" }).first())?.n);

describe("preview and confirm", () => {
  it("sorts rows into add, update, unchanged and rejected, and writes nothing until confirmed", async () => {
    const renamed = await createDirectoryPerson({
      email: "renamed@sust.edu",
      full_name: "Old Name",
      department_id: dept.id,
      designation_id: lecturer.id,
    });
    await createDirectoryPerson({
      email: "head@sust.edu",
      full_name: "Head Person",
      department_id: dept.id,
      designation_id: lecturer.id,
    });
    await createDirectoryPerson({
      email: "same@sust.edu",
      full_name: "Same Person",
      department_id: dept.id,
      designation_id: lecturer.id,
    });
    const before = await peopleCount();

    const res = await upload(
      csv(
        "new.student@student.sust.edu,New Student,Student,,FS,,,2024001",
        "renamed@sust.edu,New Name,Teacher,,FS,,Lecturer,",
        "head@sust.edu,Head Person,Teacher,,Fiction Office,,Lecturer,",
        "same@sust.edu,Same Person,Teacher,,fiction studies,,lecturer,",
        "someone@gmail.com,Gmail Person,Teacher,,FS,,Lecturer,",
      ),
    );
    expect(res.status).toBe(201);
    expect(res.body.counts).toEqual({ total: 5, add: 1, update: 1, unchanged: 1, rejected: 2 });
    expect(res.body.update[0].changes).toEqual([
      { field: "fullName", from: "Old Name", to: "New Name" },
    ]);
    const codes = res.body.rejected.map((row: Row) => (row.error as Row).code);
    expect(codes).toEqual(["UNKNOWN_DEPARTMENT", "EMAIL_NOT_ALLOWED"]);
    expect(await peopleCount()).toBe(before);

    const done = await confirm(res.body.batchId);
    expect(done.status).toBe(200);
    expect(done.body.counts).toEqual({ added: 1, updated: 1, unchanged: 1, rejected: 2 });
    expect((await db("directory_people").where({ id: renamed.id }).first()).full_name).toBe(
      "New Name",
    );
    expect(
      await db("directory_people").where({ email: "new.student@student.sust.edu" }),
    ).toHaveLength(1);
    expect(await db("directory_people").where({ email: "someone@gmail.com" })).toHaveLength(0);
    const log = await db("audit_logs").where({ action: "directory.import_applied" });
    expect(log).toHaveLength(1);
  });

  it("warns when an update moves a person who holds an authority", async () => {
    const head = await createDirectoryPerson({
      email: "head@sust.edu",
      department_id: dept.id,
      designation_id: lecturer.id,
    });
    const other = await createUnit({ name: "Other Studies", short_code: "OS" });
    await db("approval_authorities").insert({
      id: randomUUID(),
      person_id: head.id,
      authority_type: "DepartmentHead",
      unit_id: dept.id,
    });
    const res = await upload(
      csv(`head@sust.edu,${String(head.full_name)},Teacher,,${String(other.name)},,Lecturer,`),
    );
    expect(res.body.counts.update).toBe(1);
    expect(res.body.update[0].warnings).toHaveLength(1);
  });

  it("imports 49 rows together", async () => {
    const lines: string[] = [];
    for (let i = 1; i <= 30; i += 1) {
      lines.push(`s${i}@student.sust.edu,Student ${i},Student,,FS,,,REG${i}`);
    }
    for (let i = 1; i <= 15; i += 1)
      lines.push(`t${i}@sust.edu,Teacher ${i},Teacher,,FS,,Lecturer,`);
    for (let i = 1; i <= 4; i += 1) {
      lines.push(
        `o${i}@sust.edu,Officer ${i},${i % 2 ? "Staff/Officer" : "Officer"},,,FO,Lecturer,`,
      );
    }
    const res = await upload(csv(...lines));
    expect(res.body.counts).toMatchObject({ total: 49, add: 49, rejected: 0 });
    expect((await confirm(res.body.batchId)).body.counts.added).toBe(49);
    expect(await peopleCount()).toBe(49);
    expect(await db("directory_people").where({ profile: "Officer" })).toHaveLength(4);
  });

  it("rejects duplicates in the file, taken registration numbers and unknown names, and matches by short code", async () => {
    await createDirectoryPerson({
      profile: "Student",
      registration_number: "TAKEN1",
      department_id: dept.id,
    });
    const res = await upload(
      csv(
        "a@sust.edu,A,Teacher,,fs,,Lecturer,",
        "a@sust.edu,A Again,Teacher,,FS,,Lecturer,",
        "b@student.sust.edu,B,Student,,FS,,,R-1",
        "c@student.sust.edu,C,Student,,FS,,,r-1",
        "d@student.sust.edu,D,Student,,FS,,,TAKEN1",
        "e@sust.edu,E,Teacher,,FS,,Nobody,",
        "f@sust.edu,F,Teacher,,  FICTION   studies ,,Lecturer,",
      ),
    );
    expect(res.status).toBe(201);
    expect(res.body.add.map((row: Row) => row.email)).toEqual([
      "a@sust.edu",
      "b@student.sust.edu",
      "f@sust.edu",
    ]);
    expect(res.body.rejected.map((row: Row) => (row.error as Row).code)).toEqual([
      "DUPLICATE_EMAIL_IN_FILE",
      "DUPLICATE_REGISTRATION_IN_FILE",
      "REGISTRATION_NUMBER_TAKEN",
      "UNKNOWN_DESIGNATION",
    ]);
  });

  it("holds each profile to its own email domain", async () => {
    const res = await upload(
      csv(
        "x1@sust.edu,X1,Student,,FS,,,R1",
        "x2@student.sust.edu,X2,Teacher,,FS,,Lecturer,",
        "x3@mail.sust.edu,X3,Teacher,,FS,,Lecturer,",
        "x4@gmail.com,X4,Officer,,,FO,Lecturer,",
        "x5@sust.edu,X5,Professor,,FS,,Lecturer,",
        "x6@sust.edu,X6,Staff/Officer,,,FO,Lecturer,",
      ),
    );
    expect(res.body.add.map((row: Row) => row.email)).toEqual(["x6@sust.edu"]);
    expect(res.body.rejected.map((row: Row) => (row.error as Row).code)).toEqual([
      "EMAIL_NOT_ALLOWED",
      "EMAIL_NOT_ALLOWED",
      "EMAIL_NOT_ALLOWED",
      "EMAIL_NOT_ALLOWED",
      "INVALID_PROFILE",
    ]);
  });

  it("refuses an expired preview and applies nothing", async () => {
    const res = await upload(csv("a@sust.edu,A,Teacher,,FS,,Lecturer,"));
    await db("directory_import_batches")
      .where({ id: res.body.batchId })
      .update({ expires_at: new Date(Date.now() - 1000) });
    const late = await confirm(res.body.batchId);
    expect(late.status).toBe(410);
    expect(late.body.error.code).toBe("IMPORT_EXPIRED");
    expect(await peopleCount()).toBe(0);
  });

  it("gives the stored result on a second confirm and changes nothing", async () => {
    const res = await upload(csv("a@sust.edu,A,Teacher,,FS,,Lecturer,"));
    const first = await confirm(res.body.batchId);
    const second = await confirm(res.body.batchId);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await peopleCount()).toBe(1);
    expect(await db("audit_logs").where({ action: "directory.import_applied" })).toHaveLength(1);
  });

  it("checks the rows again at confirm and skips a row that is no longer valid", async () => {
    const res = await upload(
      csv("a@sust.edu,A,Teacher,,FS,,Lecturer,", "b@sust.edu,B,Teacher,,FS,,Lecturer,"),
    );
    await createDirectoryPerson({
      email: "b@sust.edu",
      department_id: dept.id,
      designation_id: lecturer.id,
      full_name: "B",
    });
    await db("directory_units").where({ id: dept.id }).update({ is_active: 0 });
    const done = await confirm(res.body.batchId);
    expect(done.body.counts).toMatchObject({ added: 0, unchanged: 1, rejected: 1 });
    expect(done.body.rejected[0].error.code).toBe("INACTIVE_DEPARTMENT");
    expect(await peopleCount()).toBe(1);
  });

  it("applies all rows or none: a failure after the writes leaves the directory untouched", async () => {
    const res = await upload(
      csv("a@sust.edu,A,Teacher,,FS,,Lecturer,", "b@sust.edu,B,Teacher,,FS,,Lecturer,"),
    );
    const spy = vi.spyOn(audit, "log").mockRejectedValueOnce(new Error("audit is down"));
    const failed = await confirm(res.body.batchId);
    spy.mockRestore();
    expect(failed.status).toBe(500);
    expect(await peopleCount()).toBe(0);
    expect((await db("directory_import_batches").first())?.status).toBe("pending");
    expect((await confirm(res.body.batchId)).body.counts.added).toBe(2);
  });

  it("never changes an account's mobile number", async () => {
    const person = await createDirectoryPerson({
      email: "linked@sust.edu",
      full_name: "Linked",
      department_id: dept.id,
      designation_id: lecturer.id,
      mobile: "01700000000",
    });
    const account = await createUser({
      email: "linked@sust.edu",
      directory_person_id: person.id,
      mobile: "01711111111",
    });
    const res = await upload(
      csv("linked@sust.edu,Linked Renamed,Teacher,01822222222,FS,,Lecturer,"),
    );
    await confirm(res.body.batchId);
    expect((await db("users").where({ id: account.id }).first()).mobile).toBe("01711111111");
    expect((await db("directory_people").where({ id: person.id }).first()).mobile).toBe(
      "01822222222",
    );
  });
});

describe("the file", () => {
  it("serves the template with the header and fictional rows", async () => {
    const res = await request(app).get(`${BASE}/template.csv`).set(bearer(admin));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.text.split("\r\n")[0]).toBe(HEADER);
  });

  it.each([
    [
      "more rows than the limit",
      () => csv(...Array(2001).fill("a@sust.edu,A,Teacher,,FS,,Lecturer,")),
      "text/csv",
      413,
    ],
    ["a file over 1 MB", () => Buffer.alloc(1024 * 1024 + 10, "a"), "text/csv", 413],
    ["another content type", () => csv("a@sust.edu,A,Teacher,,FS,,Lecturer,"), "image/png", 415],
    ["a missing required column", () => "email,full_name\na@sust.edu,A", "text/csv", 422],
    ["an unknown column", () => `${HEADER},nickname\na@sust.edu,A,Teacher,,,,,,x`, "text/csv", 422],
    ["bytes that are not UTF-8", () => Buffer.from([0xff, 0xfe, 0xfa, 0x0a]), "text/csv", 422],
  ])("refuses %s", async (_name, content, type, status) => {
    const res = await upload(content(), { type });
    expect(res.status).toBe(status);
    expect(await db("directory_import_batches").count({ n: "*" }).first()).toMatchObject({ n: 0 });
  });

  it("accepts a byte-order mark and Windows line endings", async () => {
    const res = await upload(`\uFEFF${HEADER}\r\na@sust.edu,A,Teacher,,FS,,Lecturer,\r\n`);
    expect(res.status).toBe(201);
    expect(res.body.counts.add).toBe(1);
  });
});
