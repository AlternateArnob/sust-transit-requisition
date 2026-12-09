import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { logger } from "../../config/logger.js";
import { db } from "../../db/knex.js";
import { isValidStorageName, uploadRoot, deleteStoredFile } from "../../services/fileStorage.js";

// Orphan cleanup (Part 1 §14). An upload inserts its `files` row and points a user or requisition
// at it in the same transaction. Replacing a signature keeps the old file (a requisition or
// approval may have been signed with it), so it becomes an orphan unless a requisition kept it; the
// rest appear after a crash or a manual database edit. This runs as a nightly safety net
// (Part 2 Step 24 schedules it).

/** A file must be this old before it can count as an orphan, so an upload in flight is never hit. */
export const ORPHAN_MIN_AGE_HOURS = 24;

/** Rows handled per run; a backlog larger than this is finished by the next run. */
const BATCH_SIZE = 500;

export interface PurgeOptions {
  /** "Now" for the age check (tests). */
  now?: Date;
  minAgeHours?: number;
}

export interface PurgeResult {
  /** `files` rows (and with them their `file_blobs` bytes) that were removed. */
  deletedRows: number;
  /** Files in `UPLOAD_DIR` that no `files` row points at (disk driver only). */
  deletedStrayFiles: number;
}

/**
 * Deletes old `files` rows that nothing refers to, then their bytes. A file is referenced by a
 * user's current signature (`users.signature_file_id`), a requisition's supporting document, or a
 * signature kept as history on a requisition (`requester_signature_file_id`,
 * `recommender_signature_file_id`, Directory D1). Those history references are also enforced by
 * the database (`ON DELETE RESTRICT`), so a signature that history needs can never be deleted.
 *
 *
 * - `file_blobs` goes with the row (ON DELETE CASCADE).
 * - a file on disk is removed after the row is gone, whichever driver is configured now, so
 *   switching `STORAGE_DRIVER` never strands old files.
 *
 * Each row is deleted by a single statement that repeats the "unreferenced and old" test, so a file
 * that gets attached between the lookup and the delete is left alone. A second sweep removes
 * files in `UPLOAD_DIR` that have no row at all (a crash between writing the file and inserting
 * the row). Safe to run at any time and from several processes at once.
 */
export async function purgeOrphanFiles(options: PurgeOptions = {}): Promise<PurgeResult> {
  const now = options.now ?? new Date();
  const cutoff = new Date(
    now.getTime() - (options.minAgeHours ?? ORPHAN_MIN_AGE_HOURS) * 3_600_000,
  );

  const deletedRows = await purgeOrphanRows(cutoff);
  const deletedStrayFiles = await purgeStrayDiskFiles(cutoff);

  if (deletedRows > 0 || deletedStrayFiles > 0) {
    logger.info({ deletedRows, deletedStrayFiles }, "Purged orphan files");
  }
  return { deletedRows, deletedStrayFiles };
}

const ORPHAN_CONDITION = `
  created_at < ?
  AND NOT EXISTS (SELECT 1 FROM users WHERE users.signature_file_id = files.id)
  AND NOT EXISTS (SELECT 1 FROM requisitions WHERE requisitions.supporting_document_file_id = files.id)
  AND NOT EXISTS (SELECT 1 FROM requisitions WHERE requisitions.requester_signature_file_id = files.id)
  AND NOT EXISTS (SELECT 1 FROM requisitions WHERE requisitions.recommender_signature_file_id = files.id)`;

async function purgeOrphanRows(cutoff: Date): Promise<number> {
  const candidates = await db("files")
    .whereRaw(ORPHAN_CONDITION, [cutoff])
    .select<Array<{ id: string; storage_name: string }>>("id", "storage_name")
    .orderBy("created_at")
    .limit(BATCH_SIZE);

  let deleted = 0;
  for (const file of candidates) {
    let affected: number;
    try {
      affected = await db("files")
        .where({ id: file.id })
        .whereRaw(ORPHAN_CONDITION, [cutoff])
        .delete();
    } catch (error) {
      // A requisition took the file as its signature snapshot between the test and the delete.
      if ((error as { code?: string }).code === "ER_ROW_IS_REFERENCED_2") continue;
      throw error;
    }
    if (affected === 0) continue; // attached in the meantime
    deleted += 1;
    // Only after the row is gone: a failed delete must never leave a row pointing at nothing.
    await deleteStoredFile(file.storage_name);
  }
  return deleted;
}

async function purgeStrayDiskFiles(cutoff: Date): Promise<number> {
  let names: string[];
  try {
    names = await readdir(uploadRoot());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0; // nothing was ever uploaded
    throw error;
  }

  const candidates: string[] = [];
  for (const name of names) {
    if (!isValidStorageName(name)) continue; // never touch anything this server did not create
    const info = await stat(path.join(uploadRoot(), name)).catch(() => null);
    if (info?.isFile() && info.mtime < cutoff) candidates.push(name);
  }

  let deleted = 0;
  for (let start = 0; start < candidates.length; start += BATCH_SIZE) {
    const chunk = candidates.slice(start, start + BATCH_SIZE);
    const known = await db("files")
      .whereIn("storage_name", chunk)
      .select<Array<{ storage_name: string }>>("storage_name");
    const knownNames = new Set(known.map((row) => row.storage_name));
    for (const name of chunk) {
      if (knownNames.has(name)) continue;
      await deleteStoredFile(name);
      deleted += 1;
    }
  }
  return deleted;
}
