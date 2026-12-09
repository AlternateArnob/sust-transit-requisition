import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { getFileStore } from "../../src/services/fileStore.js";
import { db, truncateAll } from "../helpers/db.js";
import { listUploads, resetUploads, tinyJpeg, tinyPdf, tinyPng } from "../helpers/files.js";
import { createOnboardedUser, draftBody } from "../helpers/requisitions.js";
import { bearer, createFreshApplicant, createUserWithPassword } from "../helpers/session.js";

// STORAGE_DRIVER=db keeps the file bytes in the `file_blobs` table instead of UPLOAD_DIR, so an
// upload survives a host whose disk is wiped on restart (Render's free tier).

const BASE = env.API_BASE_PATH;
const app = createApp();
type Row = Record<string, unknown>;

function binaryParser(res: request.Response, callback: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(chunk));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
}
const download = (url: string, token: Record<string, string>) =>
  request(app).get(url).set(token).buffer(true).parse(binaryParser);

const uploadSignature = (token: Record<string, string>, file: Buffer, name = "signature.png") =>
  request(app)
    .post(`${BASE}/me/signature`)
    .set(token)
    .attach("file", file, { filename: name, contentType: "image/png" });

const createDraft = async (user: Row) =>
  (await request(app).post(`${BASE}/requisitions`).set(bearer(user)).send(draftBody())).body
    .id as string;
const uploadDocument = (user: Row, id: string, file: Buffer, name = "letter.pdf") =>
  request(app)
    .post(`${BASE}/requisitions/${id}/supporting-document`)
    .set(bearer(user))
    .attach("file", file, { filename: name, contentType: "application/pdf" });

const blobs = () => db("file_blobs").select();

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  resetUploads();
  env.STORAGE_DRIVER = "db";
});

afterEach(() => {
  env.STORAGE_DRIVER = "disk";
});

afterAll(async () => {
  await db.destroy();
});

describe("STORAGE_DRIVER=db", () => {
  it("selects the driver from the environment on every call", () => {
    expect(getFileStore().driver).toBe("db");
    env.STORAGE_DRIVER = "disk";
    expect(getFileStore().driver).toBe("disk");
  });

  it("stores a signature in file_blobs and nothing on disk", async () => {
    const user = await createFreshApplicant();
    const png = tinyPng();
    const res = await uploadSignature(bearer(user, "onboarding"), png);
    expect(res.status).toBe(200);

    const [file] = await db("files").select();
    const [blob] = await blobs();
    expect(blob.file_id).toBe(file.id);
    expect(Buffer.from(blob.content).equals(png)).toBe(true);
    expect(file.sha256).toBe(createHash("sha256").update(png).digest("hex"));
    expect(file.size_bytes).toBe(png.length);
    expect(file.storage_name).toMatch(/^[0-9a-f-]{36}\.png$/);
    expect(listUploads()).toEqual([]);
  });

  it("sends the bytes back with the same headers as the disk driver", async () => {
    const user = await createUserWithPassword();
    const png = tinyPng();
    const up = await uploadSignature(bearer(user), png);

    const res = await download(up.body.signatureUrl, bearer(user));
    expect(res.status).toBe(200);
    expect(Buffer.isBuffer(res.body) && res.body.equals(png)).toBe(true);
    expect(res.headers["content-type"]).toMatch(/^image\/png/);
    expect(res.headers["content-disposition"]).toBe("inline");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toBe("private, max-age=0, must-revalidate");
    expect(res.headers["content-length"]).toBe(String(png.length));
  });

  it("still serves the file after the upload directory is wiped (a host restart)", async () => {
    const user = await createUserWithPassword();
    const png = tinyPng();
    const up = await uploadSignature(bearer(user), png);
    resetUploads(); // what Render does to its disk on every restart

    const res = await download(up.body.signatureUrl, bearer(user));
    expect(res.status).toBe(200);
    expect(res.body.equals(png)).toBe(true);
  });

  it("replacing the signature keeps the old blob and points the user at the new one", async () => {
    const user = await createUserWithPassword();
    const png = tinyPng();
    await uploadSignature(bearer(user), png);
    const jpeg = tinyJpeg();
    await uploadSignature(bearer(user), jpeg, "second.jpg");

    const files = await db("files").select();
    const rows = await blobs();
    expect(files).toHaveLength(2);
    expect(rows).toHaveLength(2);
    const current = (await db("users").where({ id: user.id }).first()).signature_file_id;
    const bytesOf = (id: string) => Buffer.from(rows.find((row) => row.file_id === id)?.content);
    expect(bytesOf(current).equals(jpeg)).toBe(true);
    const old = files.find((file) => file.id !== current);
    expect(bytesOf(old?.id).equals(png)).toBe(true);
  });

  it("a refused upload leaves no blob behind (the bytes roll back with the row)", async () => {
    const user = await createFreshApplicant({ is_verified: 0 });
    const res = await uploadSignature(bearer(user, "onboarding"), tinyPng());
    expect(res.status).toBe(403);
    expect(await db("files").select()).toHaveLength(0);
    expect(await blobs()).toHaveLength(0);
  });

  it("stores a supporting document, serves it as an attachment, and deletes it with the draft", async () => {
    const user = await createOnboardedUser();
    const id = await createDraft(user);
    const pdf = tinyPdf();
    const up = await uploadDocument(user, id, pdf, "Approval letter.pdf");
    expect(up.status).toBe(200);
    expect(listUploads()).toEqual([]);
    expect(await blobs()).toHaveLength(1);

    const res = await download(up.body.supportingDocumentUrl, bearer(user));
    expect(res.status).toBe(200);
    expect(res.body.equals(pdf)).toBe(true);
    expect(res.headers["content-type"]).toMatch(/^application\/pdf/);
    expect(res.headers["content-disposition"]).toContain("Approval letter.pdf");

    const removed = await request(app).delete(`${BASE}/requisitions/${id}`).set(bearer(user));
    expect(removed.status).toBe(204);
    // (the factory's signature file row is not part of this requisition)
    expect(await db("files").where({ purpose: "supporting_document" })).toHaveLength(0);
    expect(await blobs()).toHaveLength(0);
  });

  it("deleting a files row deletes its bytes (ON DELETE CASCADE): no orphan blobs", async () => {
    const user = await createUserWithPassword();
    await uploadSignature(bearer(user), tinyPng());
    expect(await blobs()).toHaveLength(1);
    await db("users").update({ signature_file_id: null });
    await db("files").delete();
    expect(await blobs()).toHaveLength(0);
  });

  it("keeps the access rules: another user gets 404, and so does a file whose bytes are gone", async () => {
    const owner = await createUserWithPassword();
    const other = await createUserWithPassword();
    const up = await uploadSignature(bearer(owner), tinyPng());

    expect((await download(up.body.signatureUrl, bearer(other))).status).toBe(404);
    await db("file_blobs").delete();
    const gone = await download(up.body.signatureUrl, bearer(owner));
    expect(gone.status).toBe(404);
  });
});

describe("STORAGE_DRIVER=disk (default)", () => {
  it("still writes to UPLOAD_DIR and never touches file_blobs", async () => {
    env.STORAGE_DRIVER = "disk";
    const user = await createFreshApplicant();
    const res = await uploadSignature(bearer(user, "onboarding"), tinyPng());
    expect(res.status).toBe(200);
    const [file] = await db("files").select();
    expect(listUploads()).toEqual([file.storage_name]);
    expect(await blobs()).toHaveLength(0);
  });
});
