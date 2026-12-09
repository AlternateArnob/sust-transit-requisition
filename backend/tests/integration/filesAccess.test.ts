import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { insertFile } from "../../src/modules/files/file.repository.js";
import { detectFileType, writeStoredFile } from "../../src/services/fileStorage.js";
import { db, truncateAll } from "../helpers/db.js";
import { createRequisition } from "../helpers/factories.js";
import { resetUploads, tinyJpeg, tinyPdf, tinyPng } from "../helpers/files.js";
import {
  createHead,
  createOnboardedUser,
  createStaff,
  DEPARTMENT,
  OFFICE,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";

// Part 1 §12.17 / Part 2 Step 21: who may download a signature or a supporting document.

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

const download = (id: unknown, user?: Row) => {
  const req = request(app).get(`${BASE}/files/${id}`);
  return user ? req.set(bearer(user)) : req;
};

/** A real file on disk plus its `files` row, attached to nothing yet. */
async function storeFile(ownerId: unknown, purpose: "signature" | "supporting_document") {
  const content = purpose === "signature" ? tinyPng() : tinyPdf();
  const detected = detectFileType(content)!;
  const written = await writeStoredFile(content, detected);
  const id = randomUUID();
  await insertFile({
    id,
    owner_user_id: String(ownerId),
    purpose,
    original_name: purpose === "signature" ? "signature.png" : "letter.pdf",
    mime_type: detected.mime,
    size_bytes: written.sizeBytes,
    storage_name: written.storageName,
    sha256: written.sha256,
  });
  return id;
}

/** The owner's real signature file, which replaces the placeholder row `createOnboardedUser` makes. */
async function giveSignature(user: Row): Promise<string> {
  const id = await storeFile(user.id, "signature");
  await db("users").where({ id: user.id }).update({ signature_file_id: id });
  return id;
}

async function submittedWithDocument(owner: Row, overrides: Row = {}): Promise<string> {
  const fileId = await storeFile(owner.id, "supporting_document");
  await createRequisition(String(owner.id), {
    status: "Pending Recommendation",
    department: owner.department ?? owner.office,
    supporting_document_file_id: fileId,
    ...overrides,
  });
  return fileId;
}

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  resetUploads();
});
afterAll(() => db.destroy());

describe("GET /files/:id - signature", () => {
  it("follows the access matrix", async () => {
    const owner = await createOnboardedUser("Teacher");
    const signature = await giveSignature(owner);
    await createRequisition(String(owner.id), { department: DEPARTMENT });

    const stranger = await createOnboardedUser("Teacher");
    const headIn = await createHead({ department: DEPARTMENT });
    const headOut = await createHead({ department: "Physics" });
    const tic = await createStaff("TransportInCharge");
    const ta = await createStaff("TransportAdministrator");
    const superAdmin = await createStaff("SuperAdmin");

    const status = async (user?: Row) => (await download(signature, user)).status;

    expect(await status(owner)).toBe(200);
    expect(await status(headIn)).toBe(200);
    expect(await status(tic)).toBe(200);
    expect(await status(ta)).toBe(200);
    expect(await status(superAdmin)).toBe(200);
    expect(await status(stranger)).toBe(404);
    expect(await status(headOut)).toBe(404);
    expect(await status()).toBe(401);
  });

  it("serves a non-owner the image with the same safe headers", async () => {
    const owner = await createOnboardedUser("Teacher");
    const signature = await giveSignature(owner);
    const tic = await createStaff("TransportInCharge");

    const res = await download(signature, tic);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^image\/png/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toMatch(/^private/);
    expect(res.headers["content-disposition"]).toBe("inline");
  });

  it("never opens to a head whose only link to the owner is a draft", async () => {
    const owner = await createOnboardedUser("Teacher");
    const signature = await giveSignature(owner);
    await createRequisition(String(owner.id), { status: "Draft", department: DEPARTMENT });
    const headIn = await createHead({ department: DEPARTMENT });
    const tic = await createStaff("TransportInCharge");

    expect((await download(signature, headIn)).status).toBe(404);
    // The Transport Office needs signatures for slips, whatever the owner has submitted.
    expect((await download(signature, tic)).status).toBe(200);
  });

  it("stays closed to a head when the owner has submitted nothing", async () => {
    const owner = await createOnboardedUser("Teacher");
    const signature = await giveSignature(owner);
    const headIn = await createHead({ department: DEPARTMENT });
    expect((await download(signature, headIn)).status).toBe(404);
  });

  it("opens to the head of the department of any submitted requisition of the owner", async () => {
    const owner = await createOnboardedUser("Teacher");
    const signature = await giveSignature(owner);
    // The requisition snapshot keeps the department it was submitted with.
    await createRequisition(String(owner.id), { department: "Physics" });
    const physicsHead = await createHead({ department: "Physics" });
    const cseHead = await createHead({ department: DEPARTMENT });

    expect((await download(signature, physicsHead)).status).toBe(200);
    expect((await download(signature, cseHead)).status).toBe(404);
  });

  it("matches an office head to an officer's requisition", async () => {
    const officer = await createOnboardedUser("Officer");
    const signature = await giveSignature(officer);
    await createRequisition(String(officer.id), {
      department: OFFICE,
      applicant_profile: "Officer",
    });
    const officeHead = await createHead({ office: OFFICE });
    const deptHead = await createHead({ department: DEPARTMENT });

    expect((await download(signature, officeHead)).status).toBe(200);
    expect((await download(signature, deptHead)).status).toBe(404);
  });

  it("does not let a head with no scope match a requisition with no department", async () => {
    const owner = await createOnboardedUser("Teacher");
    const signature = await giveSignature(owner);
    await createRequisition(String(owner.id), { department: null });
    const unscoped = await createHead({});

    expect((await download(signature, unscoped)).status).toBe(404);
  });
});

describe("GET /files/:id - supporting document", () => {
  it("follows the access matrix", async () => {
    const owner = await createOnboardedUser("Teacher");
    const doc = await submittedWithDocument(owner);

    const stranger = await createOnboardedUser("Teacher");
    const headIn = await createHead({ department: DEPARTMENT });
    const headOut = await createHead({ department: "Physics" });
    const tic = await createStaff("TransportInCharge");
    const ta = await createStaff("TransportAdministrator");
    const superAdmin = await createStaff("SuperAdmin");

    const status = async (user?: Row) => (await download(doc, user)).status;

    expect(await status(owner)).toBe(200);
    expect(await status(headIn)).toBe(200);
    expect(await status(tic)).toBe(200);
    expect(await status(ta)).toBe(200);
    expect(await status(superAdmin)).toBe(200);
    expect(await status(stranger)).toBe(404);
    expect(await status(headOut)).toBe(404);
    expect(await status()).toBe(401);
  });

  it("sends a non-owner the PDF as an attachment with safe headers", async () => {
    const owner = await createOnboardedUser("Teacher");
    const doc = await submittedWithDocument(owner);
    const ta = await createStaff("TransportAdministrator");

    const res = await download(doc, ta);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^application\/pdf/);
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="?letter\.pdf"?/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toMatch(/^private/);
  });

  it("keeps a draft's document private to its owner", async () => {
    const owner = await createOnboardedUser("Teacher");
    const doc = await submittedWithDocument(owner, { status: "Draft" });
    const headIn = await createHead({ department: DEPARTMENT });
    const tic = await createStaff("TransportInCharge");
    const ta = await createStaff("TransportAdministrator");
    const superAdmin = await createStaff("SuperAdmin");

    expect((await download(doc, owner)).status).toBe(200);
    for (const user of [headIn, tic, ta, superAdmin]) {
      expect((await download(doc, user)).status).toBe(404);
    }
  });

  it("opens again to the others once the draft is submitted", async () => {
    const owner = await createOnboardedUser("Teacher");
    const doc = await submittedWithDocument(owner, { status: "Draft" });
    const tic = await createStaff("TransportInCharge");
    expect((await download(doc, tic)).status).toBe(404);

    await db("requisitions")
      .where({ requester_id: owner.id })
      .update({ status: "Pending Recommendation" });
    expect((await download(doc, tic)).status).toBe(200);
  });

  it("is closed to everyone but the owner when no requisition uses the file", async () => {
    const owner = await createOnboardedUser("Teacher");
    const loose = await storeFile(owner.id, "supporting_document");
    const headIn = await createHead({ department: DEPARTMENT });
    const tic = await createStaff("TransportInCharge");

    expect((await download(loose, owner)).status).toBe(200);
    expect((await download(loose, headIn)).status).toBe(404);
    expect((await download(loose, tic)).status).toBe(404);
  });

  it("looks at the requisition the file is attached to, not at the owner's others", async () => {
    const owner = await createOnboardedUser("Teacher");
    // A submitted requisition in CSE exists, but the file belongs to a draft.
    await createRequisition(String(owner.id), { department: DEPARTMENT });
    const doc = await submittedWithDocument(owner, { status: "Draft" });
    const headIn = await createHead({ department: DEPARTMENT });

    expect((await download(doc, headIn)).status).toBe(404);
  });

  it("answers an out-of-scope request exactly like a missing file", async () => {
    const owner = await createOnboardedUser("Teacher");
    const doc = await submittedWithDocument(owner);
    const headOut = await createHead({ department: "Physics" });

    const denied = await download(doc, headOut);
    const missing = await download(randomUUID(), headOut);

    expect(denied.status).toBe(404);
    expect(denied.body.error.code).toBe(missing.body.error.code);
    expect(denied.body.error.message).toBe(missing.body.error.message);
  });

  it("never reaches a file with an applicant or an onboarding token", async () => {
    const owner = await createOnboardedUser("Teacher");
    const doc = await submittedWithDocument(owner);
    const applicant = await createOnboardedUser("Student");

    expect((await download(doc, applicant)).status).toBe(404);
    const onboarding = await request(app)
      .get(`${BASE}/files/${doc}`)
      .set(bearer(owner, "onboarding"));
    expect(onboarding.status).toBe(403);
  });
});

describe("a signature that a submitted requisition keeps as history", () => {
  it("is readable by the requester (the approver's) and by nobody unrelated; a draft keeps nothing", async () => {
    const teacher = await createOnboardedUser("Teacher");
    const head = await createHead({ department: DEPARTMENT });
    const stranger = await createOnboardedUser("Teacher");
    const headSignature = await storeFile(head.id, "signature");

    const submitted = await createRequisition(String(teacher.id), {
      status: "Pending on Transport Office",
      department: DEPARTMENT,
      recommender_signature_file_id: headSignature,
    });

    const res = await download(headSignature, teacher);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^image\/png/);
    expect((await download(headSignature, stranger)).status).toBe(404);

    await db("requisitions").where({ id: submitted.id }).update({ status: "Draft" });
    expect((await download(headSignature, teacher)).status).toBe(404);
  });

  it("stays readable after its owner replaced it, for the requester, the head in scope and the Transport Office", async () => {
    const teacher = await createOnboardedUser("Teacher");
    const head = await createHead({ department: DEPARTMENT });
    const outsider = await createHead({ department: "Physics" });
    const stranger = await createOnboardedUser("Teacher");
    const sign = (png: Buffer, type: string) =>
      request(app)
        .post(`${BASE}/me/signature`)
        .set(bearer(teacher))
        .attach("file", png, { filename: "signature", contentType: type });

    const first = await sign(tinyPng(), "image/png");
    const oldId = String(first.body.signatureUrl).split("/").pop();
    await createRequisition(String(teacher.id), {
      status: "Pending Recommendation",
      department: DEPARTMENT,
      requester_signature_file_id: oldId,
    });

    expect((await sign(tinyJpeg(), "image/jpeg")).status).toBe(200);
    expect((await db("users").where({ id: teacher.id }).first()).signature_file_id).not.toBe(oldId);

    for (const reader of [teacher, head, await createStaff("TransportAdministrator")]) {
      const res = await download(oldId, reader);
      expect(res.status, String(reader.role)).toBe(200);
    }
    expect((await download(oldId, outsider)).status).toBe(404);
    expect((await download(oldId, stranger)).status).toBe(404);
  });
});
