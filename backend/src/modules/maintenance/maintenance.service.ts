import { DIRECTORY_IMPORT_KEEP_HOURS } from "../../config/constants.js";
import { logger } from "../../config/logger.js";
import { db } from "../../db/knex.js";
import { OTP_SEND_WINDOW_MS } from "../../services/otp.js";
import { purgeOrphanFiles, type PurgeResult } from "../files/orphanFiles.js";

// Housekeeping (Part 1 §19.3, Part 2 Step 24). Everything here is idempotent and safe to run at
// any time and from several processes at once, so the in-process cron job, a manual call and the
// scheduled GitHub Actions call can overlap without harm.

/** Rows deleted per statement, so one run never holds a long lock on a big table. */
export const CLEANUP_BATCH_SIZE = 1000;
/** Upper bound on batches per table per run; a larger backlog is finished by the next run. */
const MAX_BATCHES = 50;

export const CLEANUP_TASKS = ["all", "auth", "files"] as const;
export type CleanupTask = (typeof CLEANUP_TASKS)[number];

export interface AuthCleanupResult {
  otpChallenges: number;
  refreshTokens: number;
  importBatches: number;
}

export interface CleanupResult {
  task: CleanupTask;
  auth?: AuthCleanupResult;
  files?: PurgeResult;
  durationMs: number;
}

async function deleteInBatches(sql: string, bindings: Date[]): Promise<number> {
  let total = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    // MySQL returns [ResultSetHeader, undefined] for raw statements.
    const [header] = (await db.raw(`${sql} LIMIT ?`, [...bindings, CLEANUP_BATCH_SIZE])) as [
      { affectedRows: number },
    ];
    total += header.affectedRows;
    if (header.affectedRows < CLEANUP_BATCH_SIZE) break;
  }
  return total;
}

/**
 * Deletes OTP challenges that can no longer matter: the code has expired AND the one-hour send
 * window (Part 1 §8.2, at most 5 sends per email per hour) has passed. An expired challenge whose
 * window is still open is kept, because deleting it would reset the per-email send counter.
 */
export function purgeExpiredOtpChallenges(now: Date = new Date()): Promise<number> {
  const windowStart = new Date(now.getTime() - OTP_SEND_WINDOW_MS);
  return deleteInBatches(
    `DELETE FROM otp_challenges
      WHERE expires_at < ?
        AND COALESCE(send_window_started_at, last_sent_at) < ?`,
    [now, windowStart],
  );
}

/**
 * Deletes refresh tokens that have expired. Revoked tokens are kept until they expire on purpose:
 * presenting a revoked token is how a replayed (stolen) token is detected and its whole family
 * revoked (Part 1 §8.4), so removing them early would turn theft detection into a plain 401.
 */
export function purgeExpiredRefreshTokens(now: Date = new Date()): Promise<number> {
  return deleteInBatches("DELETE FROM refresh_tokens WHERE expires_at < ?", [now]);
}

/** Deletes directory CSV previews that expired a day ago or more, applied or not. */
export function purgeExpiredImportBatches(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - DIRECTORY_IMPORT_KEEP_HOURS * 60 * 60 * 1000);
  return deleteInBatches("DELETE FROM directory_import_batches WHERE expires_at < ?", [cutoff]);
}

export async function runAuthCleanup(now: Date = new Date()): Promise<AuthCleanupResult> {
  const otpChallenges = await purgeExpiredOtpChallenges(now);
  const refreshTokens = await purgeExpiredRefreshTokens(now);
  const importBatches = await purgeExpiredImportBatches(now);
  return { otpChallenges, refreshTokens, importBatches };
}

const inFlight = new Map<CleanupTask, Promise<CleanupResult>>();

async function execute(task: CleanupTask): Promise<CleanupResult> {
  const startedAt = Date.now();
  const result: CleanupResult = { task, durationMs: 0 };
  if (task === "all" || task === "auth") result.auth = await runAuthCleanup();
  if (task === "all" || task === "files") result.files = await purgeOrphanFiles();
  result.durationMs = Date.now() - startedAt;
  logger.info({ ...result }, "Cleanup finished");
  return result;
}

/**
 * Runs a cleanup. A second request for the same task while one is running joins it instead of
 * starting another, so a cron tick and an HTTP call that arrive together do the work once.
 */
export function runCleanup(task: CleanupTask = "all"): Promise<CleanupResult> {
  const running = inFlight.get(task);
  if (running) return running;
  const started = execute(task).finally(() => inFlight.delete(task));
  inFlight.set(task, started);
  return started;
}
