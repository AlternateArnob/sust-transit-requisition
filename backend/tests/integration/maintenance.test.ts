import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import {
  CLEANUP_BATCH_SIZE,
  purgeExpiredImportBatches,
  purgeExpiredOtpChallenges,
  purgeExpiredRefreshTokens,
  runCleanup,
} from "../../src/modules/maintenance/maintenance.service.js";
import { OTP_SEND_WINDOW_MS } from "../../src/services/otp.js";
import { createRefreshToken, rotateRefreshToken } from "../../src/services/tokens.js";
import { db, truncateAll } from "../helpers/db.js";
import { createUser } from "../helpers/factories.js";

// Part 2 Step 24: expired OTP challenges and refresh tokens are purged daily, and the same work is
// reachable through a protected endpoint for hosts that sleep.

const BASE = env.API_BASE_PATH;
const TOKEN = "t".repeat(40);
const NOW = new Date("2026-11-30T12:00:00Z");
const DAY = 86_400_000;
const MINUTE = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

beforeEach(async () => {
  await truncateAll();
  env.CLEANUP_TOKEN = TOKEN;
});
afterEach(() => {
  env.CLEANUP_TOKEN = "";
});
afterAll(() => db.destroy());

async function insertOtp(
  email: string,
  fields: { expiresAt: Date; lastSentAt: Date; windowStartedAt?: Date | null },
) {
  await db("otp_challenges").insert({
    id: randomUUID(),
    email,
    code_hash: "salt:hash",
    purpose: "registration",
    expires_at: fields.expiresAt,
    last_sent_at: fields.lastSentAt,
    send_count: 1,
    send_window_started_at: fields.windowStartedAt === undefined ? null : fields.windowStartedAt,
  });
}

const otpEmails = async () =>
  (await db("otp_challenges").select("email").orderBy("email")).map((row) => row.email as string);

describe("purgeExpiredOtpChallenges", () => {
  it("removes expired challenges whose send window has also passed", async () => {
    await insertOtp("old@sust.edu", {
      expiresAt: ago(2 * 60 * MINUTE),
      lastSentAt: ago(2 * 60 * MINUTE + 10 * MINUTE),
      windowStartedAt: ago(2 * 60 * MINUTE + 10 * MINUTE),
    });
    expect(await purgeExpiredOtpChallenges(NOW)).toBe(1);
    expect(await otpEmails()).toEqual([]);
  });

  it("keeps a live challenge", async () => {
    await insertOtp("live@sust.edu", {
      expiresAt: new Date(NOW.getTime() + 5 * MINUTE),
      lastSentAt: ago(5 * MINUTE),
      windowStartedAt: ago(5 * MINUTE),
    });
    expect(await purgeExpiredOtpChallenges(NOW)).toBe(0);
    expect(await otpEmails()).toEqual(["live@sust.edu"]);
  });

  it("keeps an expired challenge while its hourly send window is still open", async () => {
    // Deleting it would reset the 5-sends-per-hour counter of Part 1 §8.2.
    await insertOtp("window@sust.edu", {
      expiresAt: ago(MINUTE),
      lastSentAt: ago(11 * MINUTE),
      windowStartedAt: ago(30 * MINUTE),
    });
    expect(await purgeExpiredOtpChallenges(NOW)).toBe(0);
    expect(await otpEmails()).toEqual(["window@sust.edu"]);
  });

  it("uses last_sent_at when the row has no send window, and honours the exact one-hour edge", async () => {
    await insertOtp("legacy-old@sust.edu", {
      expiresAt: ago(2 * 60 * MINUTE),
      lastSentAt: ago(OTP_SEND_WINDOW_MS + MINUTE),
      windowStartedAt: null,
    });
    await insertOtp("legacy-new@sust.edu", {
      expiresAt: ago(MINUTE),
      lastSentAt: ago(20 * MINUTE),
      windowStartedAt: null,
    });
    await insertOtp("edge@sust.edu", {
      expiresAt: ago(MINUTE),
      lastSentAt: ago(OTP_SEND_WINDOW_MS),
      windowStartedAt: ago(OTP_SEND_WINDOW_MS),
    });
    expect(await purgeExpiredOtpChallenges(NOW)).toBe(1);
    expect(await otpEmails()).toEqual(["edge@sust.edu", "legacy-new@sust.edu"]);
  });
});

describe("purgeExpiredRefreshTokens", () => {
  it("removes expired tokens, revoked or not, and keeps unexpired ones", async () => {
    const user = await createUser();
    const userId = String(user.id);
    const ttl = env.REFRESH_TOKEN_TTL_DAYS * DAY;

    const expired = await createRefreshToken(userId, {}, { now: ago(ttl + DAY) });
    const expiredRevoked = await createRefreshToken(userId, {}, { now: ago(ttl + 2 * DAY) });
    await db("refresh_tokens")
      .where({ id: expiredRevoked.id })
      .update({ revoked_at: ago(ttl + DAY) });
    const live = await createRefreshToken(userId, {}, { now: ago(DAY) });

    expect(await purgeExpiredRefreshTokens(NOW)).toBe(2);
    const left = (await db("refresh_tokens").select("id")).map((row) => row.id as string);
    expect(left).toEqual([live.id]);
    expect(left).not.toContain(expired.id);
  });

  it("keeps a revoked token until it expires, so replaying it still revokes the family", async () => {
    const user = await createUser();
    const first = await createRefreshToken(String(user.id), {}, { now: ago(DAY) });
    const second = await rotateRefreshToken(first.token, {}, ago(DAY / 2));

    expect(await purgeExpiredRefreshTokens(NOW)).toBe(0);

    // The revoked first token is still known: using it is detected as reuse, not as "unknown".
    await expect(rotateRefreshToken(first.token, {}, NOW)).rejects.toMatchObject({
      status: 401,
    });
    const family = await db("refresh_tokens").where({ id: second.id }).first();
    expect(family?.revoked_at).not.toBeNull();
  });

  it("deletes a backlog larger than one batch in a single run", async () => {
    const user = await createUser();
    const rows = Array.from({ length: CLEANUP_BATCH_SIZE * 2 + 50 }, (_, index) => ({
      id: randomUUID(),
      user_id: String(user.id),
      family_id: randomUUID(),
      token_hash: String(index).padStart(64, "0"),
      expires_at: ago(DAY),
    }));
    for (let start = 0; start < rows.length; start += 500) {
      await db("refresh_tokens").insert(rows.slice(start, start + 500));
    }

    expect(await purgeExpiredRefreshTokens(NOW)).toBe(rows.length);
    expect(await db("refresh_tokens").count({ n: "*" }).first()).toMatchObject({ n: 0 });
  });
});

describe("purgeExpiredImportBatches", () => {
  it("deletes directory previews a day after they expired and keeps newer ones", async () => {
    const batch = (expiresAt: Date) => ({
      id: randomUUID(),
      payload: JSON.stringify({ rows: [] }),
      expires_at: expiresAt,
    });
    const old = batch(ago(DAY + MINUTE));
    const recent = batch(ago(DAY - MINUTE));
    await db("directory_import_batches").insert([old, recent]);

    expect(await purgeExpiredImportBatches(NOW)).toBe(1);
    const left = await db("directory_import_batches").select("id");
    expect(left.map((row) => row.id)).toEqual([recent.id]);
  });
});

describe("runCleanup", () => {
  it("runs the auth and file parts and reports counts", async () => {
    const result = await runCleanup("all");
    expect(result).toMatchObject({
      task: "all",
      auth: { otpChallenges: 0, refreshTokens: 0, importBatches: 0 },
      files: { deletedRows: 0, deletedStrayFiles: 0 },
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("runs only the part that was asked for", async () => {
    expect(Object.keys(await runCleanup("auth"))).not.toContain("files");
    expect(Object.keys(await runCleanup("files"))).not.toContain("auth");
  });

  it("lets a second call for the same task join the run that is already going", async () => {
    const first = runCleanup("auth");
    const second = runCleanup("auth");
    expect(second).toBe(first);
    await first;
    // Once finished, the next call starts a new run.
    expect(runCleanup("auth")).not.toBe(first);
  });
});

describe("POST /internal/cleanup", () => {
  const call = (token?: string) => {
    const req = request(app).post(`${BASE}/internal/cleanup`);
    return token === undefined ? req : req.set("Authorization", token);
  };

  async function seedExpired() {
    const user = await createUser();
    await createRefreshToken(
      String(user.id),
      {},
      { now: ago(env.REFRESH_TOKEN_TTL_DAYS * DAY + DAY) },
    );
    await insertOtp("old@sust.edu", {
      expiresAt: ago(3 * 60 * MINUTE),
      lastSentAt: ago(3 * 60 * MINUTE),
      windowStartedAt: ago(3 * 60 * MINUTE),
    });
  }

  it("does not exist when CLEANUP_TOKEN is not configured", async () => {
    env.CLEANUP_TOKEN = "";
    await seedExpired();
    const response = await call(`Bearer ${TOKEN}`);
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(await db("refresh_tokens").count({ n: "*" }).first()).toMatchObject({ n: 1 });
  });

  it.each([
    ["no header", undefined],
    ["a wrong token", `Bearer ${"x".repeat(40)}`],
    ["a token of another length", "Bearer short"],
    ["another scheme", `Basic ${TOKEN}`],
    ["the bare secret", TOKEN],
    ["extra parts", `Bearer ${TOKEN} extra`],
  ])("answers 401 and deletes nothing with %s", async (_label, header) => {
    await seedExpired();
    const response = await call(header);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
    expect(await db("refresh_tokens").count({ n: "*" }).first()).toMatchObject({ n: 1 });
    expect(await db("otp_challenges").count({ n: "*" }).first()).toMatchObject({ n: 1 });
  });

  it("is not opened by a user access token", async () => {
    const { bearer } = await import("../helpers/session.js");
    const user = await createUser({ role: "SuperAdmin" });
    const response = await call(bearer(user).Authorization);
    expect(response.status).toBe(401);
  });

  it("runs the whole cleanup with the right token and returns what it did", async () => {
    await seedExpired();
    const response = await call(`Bearer ${TOKEN}`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      task: "all",
      auth: { otpChallenges: 1, refreshTokens: 1, importBatches: 0 },
      files: { deletedRows: 0, deletedStrayFiles: 0 },
    });
    expect(await db("refresh_tokens").count({ n: "*" }).first()).toMatchObject({ n: 0 });
    expect(await db("otp_challenges").count({ n: "*" }).first()).toMatchObject({ n: 0 });
  });

  it("accepts task=auth and task=files", async () => {
    await seedExpired();
    const files = await call(`Bearer ${TOKEN}`).query({ task: "files" });
    expect(files.status).toBe(200);
    expect(files.body.auth).toBeUndefined();
    expect(await db("refresh_tokens").count({ n: "*" }).first()).toMatchObject({ n: 1 });

    const auth = await call(`Bearer ${TOKEN}`).query({ task: "auth" });
    expect(auth.status).toBe(200);
    expect(auth.body.files).toBeUndefined();
    expect(auth.body.auth).toEqual({ otpChallenges: 1, refreshTokens: 1, importBatches: 0 });
  });

  it("rejects an unknown task or query key with 422", async () => {
    const task = await call(`Bearer ${TOKEN}`).query({ task: "everything" });
    expect(task.status).toBe(422);
    const key = await call(`Bearer ${TOKEN}`).query({ other: "1" });
    expect(key.status).toBe(422);
  });

  it("only answers POST", async () => {
    const response = await request(app)
      .get(`${BASE}/internal/cleanup`)
      .set("Authorization", `Bearer ${TOKEN}`);
    expect(response.status).toBe(404);
  });
});
