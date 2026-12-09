import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import { createUnit } from "../helpers/factories.js";
import {
  createHead,
  createOnboardedUser,
  createStaff,
  makeHead,
  officialTrip,
  personalTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer, createFileRow } from "../helpers/session.js";
import { approvedRequisition } from "../helpers/workflow.js";

// Directory D7: a submission records where it is routed and what the directory said about the
// requester; a recommendation records the head and the authority they used. Later changes in the
// directory (a transfer, a new head) do not rewrite them.

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const officialBody = () =>
  submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] });
const create = async (user: Row, body: object = officialBody()) =>
  (await request(app).post(`${BASE}/requisitions`).set(bearer(user)).send(body)).body;
const getRequisition = async (user: Row, id: string) =>
  (await request(app).get(`${BASE}/requisitions/${id}`).set(bearer(user))).body;
const stored = (id: string) => db("requisitions").where({ id }).first();

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("routing and the requester snapshot at submit", () => {
  it("routes Students and Teachers to their department and Officers to their office", async () => {
    const department = await createUnit({ kind: "Department", name: "IICT" });
    const office = await createUnit({ kind: "Office", name: "IICT" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    const student = await createOnboardedUser("Student", { department: "IICT" });
    const officer = await createOnboardedUser("Officer", { office: "IICT" });

    for (const [user, unit] of [
      [teacher, department],
      [student, department],
      [officer, office],
    ] as const) {
      const row = await stored((await create(user)).id);
      expect(row.routing_unit_id).toBe(unit.id);
      expect(row).toMatchObject({
        requester_email: user.email,
        requester_signature_file_id: user.signature_file_id,
      });
    }
  });

  it("keeps a draft free of a snapshot until it is submitted", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    const draft = await create(teacher, {
      mode: "draft",
      requisitionType: "Personal",
      purpose: "Bank",
      trips: [personalTrip()],
    });
    expect(await stored(draft.id)).toMatchObject({
      routing_unit_id: null,
      requester_email: null,
      requester_signature_file_id: null,
    });

    const res = await request(app)
      .post(`${BASE}/requisitions/${draft.id}/submit`)
      .set(bearer(teacher))
      .send({ declarationConfirmed: true });
    expect(res.status).toBe(200);
    expect(await stored(draft.id)).toMatchObject({
      requester_email: teacher.email,
      requester_signature_file_id: teacher.signature_file_id,
    });
    expect((await stored(draft.id)).routing_unit_id).not.toBeNull();
  });

  it("does not make the head of the other IICT unit the requester's own recommender", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    await createUnit({ kind: "Office", name: "IICT" });
    // A teacher of the IICT department who is head of the IICT office only.
    const teacher = await makeHead(await createOnboardedUser("Teacher", { department: "IICT" }), {
      office: "IICT",
    });
    expect((await create(teacher)).status).toBe("Pending Recommendation");
  });
});

describe("no active head on the unit", () => {
  it("waits for an authority, tells the Super Admins, and a new head sees it", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    const superAdmin = await createStaff("SuperAdmin");
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });

    const created = await create(teacher);
    expect(created.status).toBe("Pending Recommendation");
    expect(created.awaitingAuthority).toBe(true);
    expect(
      (await getRequisition(teacher, created.id)).awaitingAuthority,
      "the applicant's own view",
    ).toBe(true);
    const notices = await db("notifications").where({ recipient_user_id: superAdmin.id });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ type: "Configuration", link_id: created.id });

    const head = await createHead({ department: "IICT" });
    const seen = await getRequisition(teacher, created.id);
    expect(seen.awaitingAuthority).toBeUndefined();
    const inbox = await request(app).get(`${BASE}/recommender/inbox`).set(bearer(head));
    expect(inbox.body.data.map((r: { id: string }) => r.id)).toEqual([created.id]);
  });

  it("does not flag a requisition that has a head, or one that is not waiting for one", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    await createHead({ department: "IICT" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    expect((await create(teacher)).awaitingAuthority).toBeUndefined();
    const personal = await create(teacher, submitBody());
    expect(personal.status).toBe("Pending on Transport Office");
    expect(personal.awaitingAuthority).toBeUndefined();
  });
});

describe("snapshots survive later changes in the directory", () => {
  it("a teacher's transfer leaves the old requisition with the old department", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    const physics = await createUnit({ kind: "Department", name: "Physics" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    const before = await create(teacher);
    const oldRouting = (await stored(before.id)).routing_unit_id;

    const newSignature = await createFileRow(teacher.id);
    await db("users").where({ id: teacher.id }).update({
      department: "Physics",
      designation: "Professor",
      signature_file_id: newSignature.id,
    });
    const after = await create(teacher);

    // The old requisition still shows the old department, unit and signature.
    const oldView = await getRequisition(teacher, before.id);
    expect(oldView.department).toBe("IICT");
    expect(oldView.requesterSignatureUrl).toContain(String(teacher.signature_file_id));
    expect(await stored(before.id)).toMatchObject({
      routing_unit_id: oldRouting,
      requester_signature_file_id: teacher.signature_file_id,
    });
    // The new one is routed to the new department with the new signature.
    expect(after.department).toBe("Physics");
    expect(after.requesterDesignation).toBe("Professor");
    expect(after.requesterSignatureUrl).toContain(String(newSignature.id));
    expect(await stored(after.id)).toMatchObject({
      routing_unit_id: physics.id,
      requester_designation: "Professor",
      requester_signature_file_id: newSignature.id,
    });
  });

  it("a change of head leaves the old recommendation with the old name, signature and authority", async () => {
    await createUnit({ kind: "Department", name: "IICT" });
    const teacher = await createOnboardedUser("Teacher", { department: "IICT" });
    const requisition = await create(teacher);
    const head = await makeHead(await createOnboardedUser("Teacher", { department: "IICT" }), {
      department: "IICT",
    });
    const authority = await db("approval_authorities").first();
    const res = await request(app)
      .post(`${BASE}/requisitions/${requisition.id}/recommend`)
      .set(bearer(head))
      .send({ message: "Fine" });
    expect(res.status).toBe(200);
    const recorded = (await getRequisition(teacher, requisition.id)).recommenderDesignation;
    expect(recorded).toEqual(expect.any(String));

    // The head is replaced: their authority ends, and their own account changes.
    await db("approval_authorities").where({ id: authority.id }).update({ is_active: 0 });
    await db("users").where({ id: head.id }).update({ signature_file_id: null });
    await db("directory_people")
      .where({ id: head.directory_person_id })
      .update({ full_name: "Someone Else" });
    await createHead({ department: "IICT" }, { full_name: "New Head" });

    const seen = await getRequisition(teacher, requisition.id);
    expect(seen).toMatchObject({
      recommenderName: head.full_name,
      recommenderDepartment: "IICT",
      recommenderDesignation: recorded,
    });
    expect(seen.recommenderSignatureUrl).toContain(String(head.signature_file_id));
    expect(await stored(requisition.id)).toMatchObject({
      recommender_authority_id: authority.id,
      recommender_email: head.email,
      recommender_signature_file_id: head.signature_file_id,
    });
  });

  it("the confirmation slip carries the requester's signature as it was at submit", async () => {
    const { applicant, id } = await approvedRequisition();
    const original = (await stored(id)).requester_signature_file_id;
    expect(original).not.toBeNull();
    await db("users").where({ id: applicant.id }).update({ signature_file_id: null });

    const res = await request(app)
      .get(`${BASE}/requisitions/${id}/confirmation-slip`)
      .set(bearer(applicant));
    expect(res.status).toBe(200);
    expect(res.body.signatureUrl).toContain(String(original));
  });
});
