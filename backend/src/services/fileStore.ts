import { createHash } from "node:crypto";
import type { Response } from "express";
import { v4 as uuid } from "uuid";
import { env } from "../config/env.js";
import { db } from "../db/knex.js";
import type { DbExecutor } from "../db/transaction.js";
import { notFound } from "../errors/AppError.js";
import {
  deleteStoredFile,
  isValidStorageName,
  uploadRoot,
  writeStoredFile,
  type DetectedFile,
  type WrittenFile,
} from "./fileStorage.js";

// Where the bytes of an uploaded file live (Part 1 §14). The `files` table (who owns it, its type,
// its hash) is the same either way; only the bytes move:
//   disk - a file in UPLOAD_DIR under a random name (default; development and servers with a disk).
//   db   - a row in `file_blobs` (hosts whose disk is wiped on restart, such as Render's free tier).
//
// An upload is three steps so both drivers stay safe around the database transaction:
//   1. stage()   before the transaction. disk: writes the file now. db: nothing to do yet.
//   2. persist() inside the transaction, right after the `files` row is inserted. db: inserts the
//                bytes, so they commit or roll back together with the row. disk: nothing to do.
//   3. discard() disk only: after a rollback (the new file) or after the commit (a replaced or
//                deleted file). For db it does nothing: ON DELETE CASCADE removed the bytes.

/** A validated upload that is ready to be attached to a `files` row. */
export interface StagedFile extends WrittenFile {
  buffer: Buffer;
}

/** The part of a `files` row needed to send the bytes back. */
export interface StoredFileRef {
  id: string;
  storage_name: string;
  mime_type: string;
}

export interface FileStore {
  readonly driver: "disk" | "db";
  stage(buffer: Buffer, detected: DetectedFile): Promise<StagedFile>;
  persist(executor: DbExecutor, fileId: string, staged: StagedFile): Promise<void>;
  discard(storageName: string): Promise<void>;
  /** Sends the bytes as the response body. Throws a 404 `AppError` when they are gone. */
  send(res: Response, file: StoredFileRef): Promise<void>;
}

const diskStore: FileStore = {
  driver: "disk",

  async stage(buffer, detected) {
    return { ...(await writeStoredFile(buffer, detected)), buffer };
  },

  async persist() {
    // The bytes are already on disk.
  },

  discard: deleteStoredFile,

  async send(res, file) {
    if (!isValidStorageName(file.storage_name)) throw notFound("File not found");
    await new Promise<void>((resolve, reject) => {
      // `root` keeps send's dotfile check to the file name, not to the upload directory's path.
      res.sendFile(file.storage_name, { root: uploadRoot(), cacheControl: false }, (error) => {
        if (!error) return resolve();
        // The client went away mid-transfer: nothing more to send.
        if (res.headersSent) return resolve();
        const code = (error as NodeJS.ErrnoException).code;
        reject(code === "ENOENT" ? notFound("File not found") : error);
      });
    });
  },
};

const dbStore: FileStore = {
  driver: "db",

  async stage(buffer, detected) {
    // The storage name keeps the same shape as on disk, so the `files` row looks the same.
    return {
      storageName: `${uuid()}.${detected.ext}`,
      sha256: createHash("sha256").update(buffer).digest("hex"),
      sizeBytes: buffer.length,
      buffer,
    };
  },

  async persist(executor, fileId, staged) {
    await executor("file_blobs").insert({ file_id: fileId, content: staged.buffer });
  },

  async discard() {
    // Nothing to clean up: a rolled-back transaction never stored the bytes, and deleting the
    // `files` row deleted them (ON DELETE CASCADE).
  },

  async send(res, file) {
    const row = await db("file_blobs")
      .where({ file_id: file.id })
      .first<{ content: Buffer }>("content");
    if (!row) throw notFound("File not found");
    res.send(row.content);
  },
};

/** The store selected by `STORAGE_DRIVER`. Read on every call, so tests can switch it. */
export function getFileStore(): FileStore {
  return env.STORAGE_DRIVER === "db" ? dbStore : diskStore;
}
