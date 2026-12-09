import { randomUUID } from "node:crypto";
import { existsSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { insertFile } from "../../src/modules/files/file.repository.js";
import { ORPHAN_MIN_AGE_HOURS, purgeOrphanFiles } from "../../src/modules/files/orphanFiles.js";
import { detectFileType, writeStoredFile } from "../../src/services/fileStorage.js";
import { db, truncateAll } from "../helpers/db.js";
import { createRequisition } from "../helpers/factories.js";
import { listUploads, resetUploads, tinyPdf, tinyPng } from "../helpers/files.js";
import { createUserWithPassword } from "../helpers/session.js";

// Part 1 §14: a nightly job deletes `files` rows that nothing refers to and that are older than 24 h.

const HOUR = 3_600_000;
const NOW = new Date("2026-11-30T12:00:00Z");
const hoursAgo = (hours: number): Date => new Date(NOW.getTime() - hours * HOUR);
const uploadPath = (name: string) => join(process.env.UPLOAD_DIR as string, name);

type Purpose = "signature" | "supporting_document";

/** A `files` row with real bytes on disk, created `ageHours` before NOW. */
async function storeFile(ownerId: unknown, purpose: Purpose, ageHours: number) {
  const content = purpose === "signature" ? tinyPng() : tinyPdf();
  const detected = detectFileType(content)!;
  const written = await writeStoredFile(content, detected);
  const id = randomUUID();
  await insertFile({
    id,
    owner_user_id: String(ownerId),
    purpose,
    original_name: "file",
    mime_type: detected.mime,
    size_bytes: written.sizeBytes,
    storage_name: written.storageName,
    sha256: written.sha256,
  });
  await db("files")
    .where({ id })
    .update({ created_at: hoursAgo(ageHours) });
  return { id, storageName: written.storageName };
}

const rowExists = async (id: string) => (await db("files").where({ id }).first()) !== undefined;

beforeEach(async () => {
  await truncateAll();
  resetUploads();
});
afterEach(() => {
  env.STORAGE_DRIVER = "disk";
});
afterAll(() => db.destroy());

describe("purgeOrphanFiles and signatures kept as history", () => {
  it("keeps an old signature that a requisition kept (requester or recommender) and still removes a true orphan", async () => {
    const owner = await createUserWithPassword();
    const requesterSignature = await storeFile(owner.id, "signature", 100);
    const recommenderSignature = await storeFile(owner.id, "signature", 100);
    const orphan = await storeFile(owner.id, "signature", 100);
    await createRequisition(String(owner.id), {
      requester_signature_file_id: requesterSignature.id,
      recommender_signature_file_id: recommenderSignature.id,
    });

    const result = await purgeOrphanFiles({ now: NOW });

    expect(result.deletedRows).toBe(1);
    for (const kept of [requesterSignature, recommenderSignature]) {
      expect(await rowExists(kept.id)).toBe(true);
      expect(existsSync(uploadPath(kept.storageName))).toBe(true);
    }
    expect(await rowExists(orphan.id)).toBe(false);
    expect(existsSync(uploadPath(orphan.storageName))).toBe(false);
  });
});

describe("purgeOrphanFiles", () => {
  it("removes old unreferenced files (row and bytes) and keeps everything else", async () => {
    const owner = await createUserWithPassword();

    const signature = await storeFile(owner.id, "signature", 100);
    await db("users").where({ id: owner.id }).update({ signature_file_id: signature.id });

    const document = await storeFile(owner.id, "supporting_document", 100);
    await createRequisition(String(owner.id), { supporting_document_file_id: document.id });

    const oldOrphan = await storeFile(owner.id, "signature", 30);
    const youngOrphan = await storeFile(owner.id, "supporting_document", 2);

    const result = await purgeOrphanFiles({ now: NOW });

    expect(result).toEqual({ deletedRows: 1, deletedStrayFiles: 0 });
    expect(await rowExists(oldOrphan.id)).toBe(false);
    expect(existsSync(uploadPath(oldOrphan.storageName))).toBe(false);

    expect(await rowExists(youngOrphan.id)).toBe(true);
    expect(existsSync(uploadPath(youngOrphan.storageName))).toBe(true);
    expect(await rowExists(signature.id)).toBe(true);
    expect(existsSync(uploadPath(signature.storageName))).toBe(true);
    expect(await rowExists(document.id)).toBe(true);
    expect(existsSync(uploadPath(document.storageName))).toBe(true);
  });

  it("uses the 24 hour limit by default and honours a different one", async () => {
    expect(ORPHAN_MIN_AGE_HOURS).toBe(24);
    const owner = await createUserWithPassword();
    const justUnder = await storeFile(owner.id, "signature", 23.9);
    const justOver = await storeFile(owner.id, "signature", 24.1);

    await purgeOrphanFiles({ now: NOW });
    expect(await rowExists(justUnder.id)).toBe(true);
    expect(await rowExists(justOver.id)).toBe(false);

    await purgeOrphanFiles({ now: NOW, minAgeHours: 1 });
    expect(await rowExists(justUnder.id)).toBe(false);
  });

  it("does nothing when there are no orphans, and is safe to run twice", async () => {
    const owner = await createUserWithPassword();
    const orphan = await storeFile(owner.id, "signature", 48);

    expect(await purgeOrphanFiles({ now: NOW })).toEqual({ deletedRows: 1, deletedStrayFiles: 0 });
    expect(await purgeOrphanFiles({ now: NOW })).toEqual({ deletedRows: 0, deletedStrayFiles: 0 });
    expect(await rowExists(orphan.id)).toBe(false);
  });

  it("treats a replaced signature as an orphan but not the current one", async () => {
    const owner = await createUserWithPassword();
    const replaced = await storeFile(owner.id, "signature", 72);
    const current = await storeFile(owner.id, "signature", 72);
    await db("users").where({ id: owner.id }).update({ signature_file_id: current.id });

    await purgeOrphanFiles({ now: NOW });

    expect(await rowExists(replaced.id)).toBe(false);
    expect(await rowExists(current.id)).toBe(true);
  });

  it("removes the stored bytes of an orphan with STORAGE_DRIVER=db (ON DELETE CASCADE)", async () => {
    env.STORAGE_DRIVER = "db";
    const owner = await createUserWithPassword();
    const orphan = await storeFile(owner.id, "signature", 48);
    await db("file_blobs").insert({ file_id: orphan.id, content: tinyPng() });

    await purgeOrphanFiles({ now: NOW });

    expect(await rowExists(orphan.id)).toBe(false);
    expect(await db("file_blobs").where({ file_id: orphan.id })).toHaveLength(0);
  });

  it("does not stop at a row whose file is already gone from disk", async () => {
    const owner = await createUserWithPassword();
    const missing = await storeFile(owner.id, "signature", 48);
    const other = await storeFile(owner.id, "signature", 48);
    // The bytes vanished earlier (e.g. a wiped disk), so there is nothing to unlink.
    const { unlinkSync } = await import("node:fs");
    unlinkSync(uploadPath(missing.storageName));

    const result = await purgeOrphanFiles({ now: NOW });

    expect(result.deletedRows).toBe(2);
    expect(await rowExists(missing.id)).toBe(false);
    expect(await rowExists(other.id)).toBe(false);
  });
});

describe("purgeOrphanFiles - files without a row", () => {
  const stray = (name: string, ageHours: number) => {
    writeFileSync(uploadPath(name), tinyPng());
    const when = hoursAgo(ageHours);
    utimesSync(uploadPath(name), when, when);
  };

  it("removes an old server-named file that no row points at, and keeps the rest", async () => {
    const owner = await createUserWithPassword();
    const known = await storeFile(owner.id, "signature", 100);
    await db("users").where({ id: owner.id }).update({ signature_file_id: known.id });
    const old = `${randomUUID()}.png`;
    const young = `${randomUUID()}.png`;
    stray(old, 48);
    stray(young, 1);
    // Anything the server did not create is never touched.
    writeFileSync(uploadPath("notes.txt"), "keep me");
    const longAgo = hoursAgo(500);
    utimesSync(uploadPath("notes.txt"), longAgo, longAgo);
    // The file's mtime is old, but its row exists (an unreferenced row is the row pass's business).
    const withRow = await storeFile(owner.id, "signature", 1);
    const oldMtime = hoursAgo(90);
    utimesSync(uploadPath(withRow.storageName), oldMtime, oldMtime);

    const result = await purgeOrphanFiles({ now: NOW });

    expect(result).toEqual({ deletedRows: 0, deletedStrayFiles: 1 });
    expect(listUploads()).toEqual(
      [known.storageName, young, "notes.txt", withRow.storageName].sort(),
    );
  });

  it("copes with an upload directory that does not exist yet", async () => {
    const { rmSync } = await import("node:fs");
    rmSync(process.env.UPLOAD_DIR as string, { recursive: true, force: true });
    expect(await purgeOrphanFiles({ now: NOW })).toEqual({ deletedRows: 0, deletedStrayFiles: 0 });
  });
});
