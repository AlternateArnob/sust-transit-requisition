import { createHash } from "node:crypto";
import { IDEMPOTENCY_KEY_MAX_LENGTH, IDEMPOTENCY_TTL_HOURS } from "../../config/constants.js";
import type { Trx } from "../../db/transaction.js";
import { fromDbDateTime } from "../../db/time.js";
import { conflict, validation } from "../../errors/AppError.js";

// `Idempotency-Key` for POST /requisitions (Part 1 §7.5). The key row is inserted first, inside
// the transaction that creates the requisition, and completed with the response at the end, so the
// key and the requisition commit or roll back together. A second request with the same key waits
// on the first one's row lock and then gets the stored response instead of creating anything.

export const IDEMPOTENCY_HEADER = "Idempotency-Key";

/** Printable ASCII without spaces, 1-100 characters (e.g. a UUID). */
const KEY_PATTERN = /^[\x21-\x7e]+$/;

export function parseIdempotencyKey(header: string | undefined): string | undefined {
  if (header === undefined) return undefined;
  const key = header.trim();
  if (key.length === 0 || key.length > IDEMPOTENCY_KEY_MAX_LENGTH || !KEY_PATTERN.test(key)) {
    throw validation([
      {
        path: IDEMPOTENCY_HEADER,
        message: `Use 1-${IDEMPOTENCY_KEY_MAX_LENGTH} visible characters without spaces.`,
      },
    ]);
  }
  return key;
}

/** Stable for the same request body (the parsed body has a fixed key order). */
export const hashRequest = (body: unknown): string =>
  createHash("sha256").update(JSON.stringify(body)).digest("hex");

export interface StoredResponse {
  status: number;
  body: unknown;
}

interface KeyRow {
  request_hash: string;
  status_code: number | null;
  response_json: unknown;
  created_at: string;
}

const isExpired = (createdAt: string): boolean =>
  Date.now() - (fromDbDateTime(createdAt)?.getTime() ?? 0) > IDEMPOTENCY_TTL_HOURS * 3_600_000;

/** mysql2 returns JSON columns parsed; a driver that returns text still works. */
const parseJson = (value: unknown): unknown =>
  typeof value === "string" ? (JSON.parse(value) as unknown) : value;

/**
 * Claims `key` for this request. Returns `null` when the caller should go on and create
 * (the key is now reserved by `trx`), or the stored response to send back. Throws 409
 * `IDEMPOTENCY_KEY_REUSED` when the key was used for a different request body.
 */
export async function claimIdempotencyKey(
  trx: Trx,
  userId: string,
  key: string,
  requestHash: string,
): Promise<StoredResponse | null> {
  // `ON DUPLICATE KEY UPDATE` takes the row's exclusive lock straight away, so concurrent requests
  // with the same key queue behind each other. (A plain INSERT that hits a duplicate takes a shared
  // lock first, and several waiters then deadlock when they all try to upgrade it.) The update is
  // a no-op; the locking read below tells us whether the row is ours or an earlier request's.
  await trx.raw(
    `INSERT INTO idempotency_keys (user_id, idem_key, request_hash)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = user_id`,
    [userId, key, requestHash],
  );
  const existing = await trx("idempotency_keys")
    .select<KeyRow[]>(["request_hash", "status_code", "response_json", "created_at"])
    .where({ user_id: userId, idem_key: key })
    .forUpdate()
    .first();
  if (!existing) throw new Error("Idempotency key vanished while being claimed");

  // Rows that other requests committed are always complete, so an incomplete row is the one this
  // transaction just inserted.
  if (existing.status_code === null || existing.response_json === null) return null;

  if (isExpired(existing.created_at)) {
    await trx("idempotency_keys")
      .where({ user_id: userId, idem_key: key })
      .update({
        request_hash: requestHash,
        status_code: null,
        response_json: null,
        created_at: trx.raw("NOW(3)"),
      });
    return null;
  }
  if (existing.request_hash !== requestHash) {
    throw conflict(
      "IDEMPOTENCY_KEY_REUSED",
      "This Idempotency-Key was already used for a different request.",
    );
  }
  return { status: existing.status_code, body: parseJson(existing.response_json) };
}

/** Stores the response under the key claimed by `claimIdempotencyKey`. */
export async function completeIdempotencyKey(
  trx: Trx,
  userId: string,
  key: string,
  response: StoredResponse,
): Promise<void> {
  await trx("idempotency_keys")
    .where({ user_id: userId, idem_key: key })
    .update({ status_code: response.status, response_json: JSON.stringify(response.body) });
}
