import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createDriver, createVehicle } from "../helpers/factories.js";
import { listUploads, resetUploads, tinyJpeg, tinyPdf, tinyPng } from "../helpers/files.js";
import {
  DEPARTMENT,
  FUTURE_DATE,
  createHead,
  createOnboardedUser,
  createStaff,
  draftBody,
  officialTrip,
  personalTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const post = (user: Row, body: object, headers: Record<string, string> = {}) =>
  request(app).post(`${BASE}/requisitions`).set(bearer(user)).set(headers).send(body);
const get = (user: Row, path: string) =>
  request(app).get(`${BASE}/requisitions${path}`).set(bearer(user));
const put = (user: Row, id: string, body: object) =>
  request(app)
    .put(`${BASE}/requisitions/${id}`)
    .set(bearer(user))
    .send({ requisitionType: "Personal", ...body });
const submit = (user: Row, id: string, body: object = { declarationConfirmed: true }) =>
  request(app).post(`${BASE}/requisitions/${id}/submit`).set(bearer(user)).send(body);
const del = (user: Row, id: string) =>
  request(app).delete(`${BASE}/requisitions/${id}`).set(bearer(user));
const upload = (user: Row, id: string, buffer: Buffer, name = "doc.pdf") =>
  request(app)
    .post(`${BASE}/requisitions/${id}/supporting-document`)
    .set(bearer(user))
    .attach("file", buffer, name);

const paths = (res: request.Response): string[] =>
  res.body.error.details.map((d: { path: string }) => d.path);

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  resetUploads();
});
afterAll(() => db.destroy());

describe("PUT /requisitions/:id (edit a draft)", () => {
  it("replaces the purpose and the trips, and keeps the number", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, draftBody({ requisitionType: "Departmental/Official" }));
    const res = await put(user, created.body.id, {
      requisitionType: "Departmental/Official",
      purpose: "Field visit",
      trips: [officialTrip({ date: "2031-04-01" })],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: created.body.id,
      status: "Draft",
      purpose: "Field visit",
      startDate: "2031-04-01",
    });
    expect(res.body.trips).toHaveLength(1);
  });

  it("keeps a trip id the client sends back, and drops trips it leaves out", async () => {
    const user = await createOnboardedUser();
    const created = await post(
      user,
      draftBody({
        requisitionType: "Departmental/Official",
        trips: [officialTrip(), officialTrip({ startTime: "13:00", endTime: "14:00" })],
      }),
    );
    const [first] = created.body.trips;
    const res = await put(user, created.body.id, {
      requisitionType: "Departmental/Official",
      trips: [{ ...officialTrip({ endTime: "10:30" }), id: first.id }],
    });
    expect(res.body.trips).toHaveLength(1);
    expect(res.body.trips[0]).toMatchObject({ id: first.id, endTime: "10:30" });
    expect(await db("trips").where({ requisition_id: created.body.id })).toHaveLength(1);
  });

  it("ignores `mode`: a PUT never submits, only POST /submit does", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, draftBody());
    const res = await put(user, created.body.id, {
      mode: "submit",
      purpose: "Bank",
      declarationConfirmed: true,
      trips: [personalTrip()],
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("Draft");
    expect(await db("notifications")).toHaveLength(0);
  });

  it("refuses a requisition that is no longer a draft", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, submitBody());
    const res = await put(user, created.body.id, { purpose: "Changed" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVALID_STATE");
  });

  it("answers 404 for somebody else's draft", async () => {
    const owner = await createOnboardedUser();
    const other = await createOnboardedUser();
    const created = await post(owner, draftBody());
    expect((await put(other, created.body.id, { purpose: "x" })).status).toBe(404);
    expect((await put(owner, "TRS-2031-999", { purpose: "x" })).status).toBe(404);
  });

  it("rejects a malformed id with 422", async () => {
    const user = await createOnboardedUser();
    expect((await put(user, "not-an-id", { purpose: "x" })).status).toBe(422);
  });
});

describe("POST /requisitions/:id/submit", () => {
  it("validates the stored draft and moves it forward, notifying the right people", async () => {
    const user = await createOnboardedUser();
    const tic = await createStaff("TransportInCharge");
    const created = await post(user, draftBody({ purpose: "Bank", trips: [personalTrip()] }));
    const res = await submit(user, created.body.id);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("Pending on Transport Office");
    const notes = await db("notifications");
    expect(notes.map((n) => n.recipient_user_id)).toEqual([tic.id]);
    const [row] = await db("audit_logs").where({ action: "requisition.submitted" });
    expect(row.before_json).toEqual({ status: "Draft" });
  });

  it("reports what is missing without changing the draft", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, draftBody());
    const res = await submit(user, created.body.id, {});
    expect(res.status).toBe(422);
    expect(paths(res)).toEqual(
      expect.arrayContaining(["purpose", "declarationConfirmed", "trips"]),
    );
    expect((await get(user, `/${created.body.id}`)).body.status).toBe("Draft");
  });

  it("checks the date again on submit (a draft can get old)", async () => {
    const user = await createOnboardedUser();
    const created = await post(
      user,
      draftBody({ purpose: "Bank", trips: [personalTrip({ date: "2020-01-01" })] }),
    );
    const res = await submit(user, created.body.id);
    expect(res.status).toBe(422);
    expect(paths(res)).toContain("trips.0.date");
  });

  it("needs a complete profile", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, draftBody({ purpose: "Bank", trips: [personalTrip()] }));
    await db("users").where({ id: user.id }).update({ mobile: null });
    const res = await submit(user, created.body.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PROFILE_INCOMPLETE");
  });

  it("works only once: the second call is 409", async () => {
    const user = await createOnboardedUser();
    await createStaff("TransportInCharge");
    const created = await post(user, draftBody({ purpose: "Bank", trips: [personalTrip()] }));
    expect((await submit(user, created.body.id)).status).toBe(200);
    const again = await submit(user, created.body.id);
    expect(again.status).toBe(409);
    expect(await db("notifications")).toHaveLength(1);
  });

  it("two parallel submits give one success and one 409", async () => {
    const user = await createOnboardedUser();
    await createStaff("TransportInCharge");
    const created = await post(user, draftBody({ purpose: "Bank", trips: [personalTrip()] }));
    const results = await Promise.all([
      submit(user, created.body.id),
      submit(user, created.body.id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db("notifications")).toHaveLength(1);
    expect(await db("audit_logs").where({ action: "requisition.submitted" })).toHaveLength(1);
  });

  it("answers 404 for somebody else's draft", async () => {
    const owner = await createOnboardedUser();
    const other = await createOnboardedUser();
    const created = await post(owner, draftBody({ purpose: "Bank", trips: [personalTrip()] }));
    expect((await submit(other, created.body.id)).status).toBe(404);
  });
});

describe("DELETE /requisitions/:id", () => {
  it("removes a draft, its trips and its document", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, draftBody({ trips: [personalTrip()] }));
    expect((await upload(user, created.body.id, tinyPdf())).status).toBe(200);
    expect(listUploads()).toHaveLength(1);

    const res = await del(user, created.body.id);
    expect(res.status).toBe(204);
    expect(await db("requisitions")).toHaveLength(0);
    expect(await db("trips")).toHaveLength(0);
    expect(await db("files").where({ purpose: "supporting_document" })).toHaveLength(0);
    expect(listUploads()).toHaveLength(0);
    expect(await db("audit_logs").where({ action: "requisition.deleted" })).toHaveLength(1);
    expect((await get(user, `/${created.body.id}`)).status).toBe(404);
  });

  it("refuses a submitted requisition with 409", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, submitBody());
    const res = await del(user, created.body.id);
    expect(res.status).toBe(409);
    expect(await db("requisitions")).toHaveLength(1);
  });

  it("answers 404 for somebody else's draft", async () => {
    const owner = await createOnboardedUser();
    const other = await createOnboardedUser();
    const created = await post(owner, draftBody());
    expect((await del(other, created.body.id)).status).toBe(404);
    expect(await db("requisitions")).toHaveLength(1);
  });
});

describe("GET /requisitions/mine", () => {
  it("lists only my requisitions, newest first, with their trips", async () => {
    const user = await createOnboardedUser();
    const other = await createOnboardedUser();
    const a = await post(user, submitBody());
    await post(other, submitBody());
    await new Promise((r) => setTimeout(r, 15));
    const c = await post(user, draftBody({ trips: [personalTrip()] }));
    const res = await get(user, "/mine");
    expect(res.status).toBe(200);
    expect(res.body.data.map((r: { id: string }) => r.id)).toEqual([c.body.id, a.body.id]);
    expect(res.body.data[0].trips).toHaveLength(1);
  });

  it("is empty for a new user, and closed to staff", async () => {
    const user = await createOnboardedUser();
    expect((await get(user, "/mine")).body).toEqual({ data: [] });
    expect((await get(await createStaff("TransportInCharge"), "/mine")).status).toBe(403);
  });

  it("works for a Department Head's own requisitions", async () => {
    const head = await createOnboardedUser("Teacher", { role: "DepartmentHead" });
    await post(head, submitBody());
    expect((await get(head, "/mine")).body.data).toHaveLength(1);
  });

  it("includes the mileage status of each requisition", async () => {
    const user = await createOnboardedUser();
    await post(user, submitBody());
    expect((await get(user, "/mine")).body.data[0].mileageStatus).toMatchObject({
      kind: "not-ready",
    });
  });
});

describe("GET /requisitions/:id (who may see what)", () => {
  it("shows the owner their own requisition", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, submitBody());
    const res = await get(user, `/${created.body.id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.body.id);
  });

  it("answers 404, not 403, for another applicant, and for a missing id", async () => {
    const owner = await createOnboardedUser();
    const other = await createOnboardedUser();
    const created = await post(owner, submitBody());
    expect((await get(other, `/${created.body.id}`)).status).toBe(404);
    expect((await get(owner, "/TRS-2031-999")).status).toBe(404);
    expect((await get(owner, "/bad-id")).status).toBe(422);
  });

  it("lets staff see submitted requisitions but not drafts", async () => {
    const user = await createOnboardedUser();
    const submitted = await post(user, submitBody());
    const draft = await post(user, draftBody());
    for (const role of ["TransportInCharge", "TransportAdministrator", "SuperAdmin"]) {
      const staff = await createStaff(role);
      expect((await get(staff, `/${submitted.body.id}`)).status).toBe(200);
      expect((await get(staff, `/${draft.body.id}`)).status).toBe(404);
    }
  });

  it("lets a Department Head in scope see it, and one out of scope not", async () => {
    const user = await createOnboardedUser("Teacher");
    const created = await post(
      user,
      submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] }),
    );
    const inScope = await createHead({ department: DEPARTMENT });
    const outOfScope = await createHead({ department: "Physics" });
    expect((await get(inScope, `/${created.body.id}`)).status).toBe(200);
    expect((await get(outOfScope, `/${created.body.id}`)).status).toBe(404);
  });

  it("does not show an in-scope head the applicant's draft", async () => {
    const user = await createOnboardedUser("Teacher");
    const draft = await post(user, draftBody({ requisitionType: "Departmental/Official" }));
    const head = await createHead({ department: DEPARTMENT });
    expect((await get(head, `/${draft.body.id}`)).status).toBe(404);
  });
});

describe("what the owner may see of an allocation", () => {
  const allocate = async (requisitionId: string, tripId: string, tripStatus: string) => {
    const vehicle = await createVehicle({ category: "Microbus" });
    const driver = await createDriver({ phone: "01800000000" });
    const staff = await createStaff("TransportInCharge");
    await db("allocations").insert({
      id: randomUUID(),
      requisition_id: requisitionId,
      trip_id: tripId,
      vehicle_id: vehicle.id,
      driver_id: driver.id,
      alloc_date: FUTURE_DATE,
      start_time: "09:00:00",
      end_time: "11:00:00",
      allocated_by: staff.id,
      allocated_at: new Date(),
    });
    await db("trips").where({ id: tripId }).update({ status: tripStatus });
    await db("requisitions")
      .where({ id: requisitionId })
      .update({ transport_office_remarks: "Internal remark" });
    return { vehicle, driver, staff };
  };

  it("hides it from the owner until the trip is Approved, always shows it to staff", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, submitBody());
    const tripId = created.body.trips[0].id;
    const { vehicle, driver, staff } = await allocate(created.body.id, tripId, "Pending");

    const hidden = await get(user, `/${created.body.id}`);
    expect(hidden.body.trips[0].allocation).toBeUndefined();
    expect(hidden.body.transportOfficeRemarks).toBeUndefined();

    const seenByStaff = await get(staff, `/${created.body.id}`);
    expect(seenByStaff.body.trips[0].allocation).toMatchObject({
      vehicleId: vehicle.id,
      vehicleRegistrationNumber: vehicle.registration_number,
      driverName: driver.name,
      driverPhone: "01800000000",
    });
    expect(seenByStaff.body.transportOfficeRemarks).toBe("Internal remark");

    await db("trips").where({ id: tripId }).update({ status: "Approved" });
    const shown = await get(user, `/${created.body.id}`);
    expect(shown.body.trips[0].allocation).toMatchObject({ vehicleId: vehicle.id });
    expect(shown.body.transportOfficeRemarks).toBeUndefined();

    await db("trips").where({ id: tripId }).update({ status: "Completed" });
    expect((await get(user, `/${created.body.id}`)).body.trips[0].allocation).toBeDefined();
  });
});

describe("idempotency (Part 1 §3.8)", () => {
  const key = () => `key-${randomUUID()}`;

  it("replays the first answer for the same key and body, without a second requisition", async () => {
    const user = await createOnboardedUser();
    const k = key();
    const first = await post(user, submitBody(), { "Idempotency-Key": k });
    const second = await post(user, submitBody(), { "Idempotency-Key": k });
    expect(first.status).toBe(201);
    expect(first.headers["idempotent-replay"]).toBeUndefined();
    expect(second.status).toBe(201);
    expect(second.headers["idempotent-replay"]).toBe("true");
    expect(second.body).toEqual(first.body);
    expect(await db("requisitions")).toHaveLength(1);
    expect(await db("audit_logs").where({ action: "requisition.created" })).toHaveLength(1);
  });

  it("answers 409 IDEMPOTENCY_KEY_REUSED for the same key with a different body", async () => {
    const user = await createOnboardedUser();
    const k = key();
    await post(user, submitBody(), { "Idempotency-Key": k });
    const res = await post(user, submitBody({ purpose: "Something else" }), {
      "Idempotency-Key": k,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(await db("requisitions")).toHaveLength(1);
  });

  it("keeps keys apart per user", async () => {
    const a = await createOnboardedUser();
    const b = await createOnboardedUser();
    const k = key();
    const first = await post(a, submitBody(), { "Idempotency-Key": k });
    const second = await post(b, submitBody(), { "Idempotency-Key": k });
    expect(second.status).toBe(201);
    expect(second.headers["idempotent-replay"]).toBeUndefined();
    expect(second.body.id).not.toBe(first.body.id);
  });

  it("makes concurrent requests with one key create one requisition", async () => {
    const user = await createOnboardedUser();
    const k = key();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => post(user, submitBody(), { "Idempotency-Key": k })),
    );
    expect(results.map((r) => r.status)).toEqual(Array(5).fill(201));
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await db("requisitions")).toHaveLength(1);
  });

  it("works without a key (every call creates a requisition)", async () => {
    const user = await createOnboardedUser();
    await post(user, submitBody());
    await post(user, submitBody());
    expect(await db("requisitions")).toHaveLength(2);
    expect(await db("idempotency_keys")).toHaveLength(0);
  });

  it("rejects an empty or over-long key with 422", async () => {
    const user = await createOnboardedUser();
    expect((await post(user, submitBody(), { "Idempotency-Key": "k".repeat(101) })).status).toBe(
      422,
    );
    expect((await post(user, submitBody(), { "Idempotency-Key": "bad key!" })).status).toBe(422);
    expect(await db("requisitions")).toHaveLength(0);
  });

  it("frees the key when the request fails validation", async () => {
    const user = await createOnboardedUser();
    const k = key();
    const bad = await post(user, submitBody({ purpose: "" }), { "Idempotency-Key": k });
    expect(bad.status).toBe(422);
    expect(await db("idempotency_keys")).toHaveLength(0);
    const good = await post(user, submitBody({ purpose: "Fixed" }), { "Idempotency-Key": k });
    expect(good.status).toBe(201);
  });

  it("treats a key older than 24 hours as new", async () => {
    const user = await createOnboardedUser();
    const k = key();
    await post(user, submitBody(), { "Idempotency-Key": k });
    await db("idempotency_keys").update({ created_at: db.raw("NOW(3) - INTERVAL 25 HOUR") });
    const again = await post(user, submitBody(), { "Idempotency-Key": k });
    expect(again.status).toBe(201);
    expect(again.headers["idempotent-replay"]).toBeUndefined();
    expect(await db("requisitions")).toHaveLength(2);
  });
});

describe("POST /requisitions/:id/supporting-document", () => {
  const draftOf = async (user: Row) => (await post(user, draftBody())).body.id as string;

  it.each([
    ["a PDF", tinyPdf, "application/pdf"],
    ["a PNG", tinyPng, "image/png"],
    ["a JPEG", tinyJpeg, "image/jpeg"],
  ])("accepts %s", async (_name, make, mime) => {
    const user = await createOnboardedUser();
    const id = await draftOf(user);
    const res = await upload(user, id, make(), "Letter.bin");
    expect(res.status).toBe(200);
    expect(res.body.supportingDocumentName).toBe("Letter.bin");
    expect(res.body.supportingDocumentUrl).toMatch(new RegExp(`^${BASE}/files/[0-9a-f-]{36}$`));
    const [file] = await db("files").where({ purpose: "supporting_document" });
    expect(file).toMatchObject({ mime_type: mime, owner_user_id: user.id });
    expect(listUploads()).toEqual([file.storage_name]);
    expect(await db("audit_logs").where({ action: "requisition.document_uploaded" })).toHaveLength(
      1,
    );
  });

  it("lets the owner download it through /files/:id", async () => {
    const user = await createOnboardedUser();
    const id = await draftOf(user);
    const res = await upload(user, id, tinyPdf());
    const download = await request(app).get(res.body.supportingDocumentUrl).set(bearer(user));
    expect(download.status).toBe(200);
    expect(download.headers["content-type"]).toContain("application/pdf");
  });

  it("decides the type from the content, not the name or the claimed type", async () => {
    const user = await createOnboardedUser();
    const id = await draftOf(user);
    const res = await request(app)
      .post(`${BASE}/requisitions/${id}/supporting-document`)
      .set(bearer(user))
      .attach("file", Buffer.from("<script>alert(1)</script>"), {
        filename: "evil.pdf",
        contentType: "application/pdf",
      });
    expect(res.status).toBe(422);
    expect(paths(res)).toContain("file");
    expect(listUploads()).toHaveLength(0);
    expect(await db("files").where({ purpose: "supporting_document" })).toHaveLength(0);
  });

  it("answers 413 for a file over the limit", async () => {
    const user = await createOnboardedUser();
    const id = await draftOf(user);
    const big = tinyPdf();
    const res = await upload(
      user,
      id,
      Buffer.concat([big, Buffer.alloc(env.MAX_DOCUMENT_BYTES, 0x20)]),
    );
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(listUploads()).toHaveLength(0);
  });

  it("replaces the previous document and deletes the old file from disk", async () => {
    const user = await createOnboardedUser();
    const id = await draftOf(user);
    await upload(user, id, tinyPdf(), "first.pdf");
    const second = await upload(user, id, tinyPng(), "second.png");
    expect(second.body.supportingDocumentName).toBe("second.png");
    const files = await db("files").where({ purpose: "supporting_document" });
    expect(files).toHaveLength(1);
    expect(listUploads()).toEqual([files[0].storage_name]);
  });

  it("is allowed again when the requisition was sent back", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, submitBody());
    expect((await upload(user, created.body.id, tinyPdf())).status).toBe(409);
    await db("requisitions")
      .where({ id: created.body.id })
      .update({ status: "Information Requested" });
    expect((await upload(user, created.body.id, tinyPdf())).status).toBe(200);
  });

  it("refuses a submitted requisition with 409 and stores nothing", async () => {
    const user = await createOnboardedUser();
    const created = await post(user, submitBody());
    const res = await upload(user, created.body.id, tinyPdf());
    expect(res.status).toBe(409);
    expect(listUploads()).toHaveLength(0);
    expect(await db("files").where({ purpose: "supporting_document" })).toHaveLength(0);
  });

  it("answers 404 for somebody else's draft and for staff-roles 403", async () => {
    const owner = await createOnboardedUser();
    const other = await createOnboardedUser();
    const id = await draftOf(owner);
    expect((await upload(other, id, tinyPdf())).status).toBe(404);
    expect((await upload(await createStaff("SuperAdmin"), id, tinyPdf())).status).toBe(403);
    expect(listUploads()).toHaveLength(0);
  });

  it("needs a file field, and multipart", async () => {
    const user = await createOnboardedUser();
    const id = await draftOf(user);
    const none = await request(app)
      .post(`${BASE}/requisitions/${id}/supporting-document`)
      .set(bearer(user))
      .field("x", "y");
    expect(none.status).toBe(400);
    const json = await request(app)
      .post(`${BASE}/requisitions/${id}/supporting-document`)
      .set(bearer(user))
      .send({ file: "abc" });
    expect(json.status).toBe(415);
    expect(json.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });
});
