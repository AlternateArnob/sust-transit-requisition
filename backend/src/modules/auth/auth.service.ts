import type { OtpPurpose } from "../../config/constants.js";
import { LOGIN_LOCKOUT_MINUTES, LOGIN_MAX_FAILED_ATTEMPTS } from "../../config/constants.js";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { db } from "../../db/knex.js";
import { fromDbDateTime } from "../../db/time.js";
import { normaliseEmail } from "../../domain/directoryRules.js";
import { isSustEmail } from "../../domain/recommendation.js";
import {
  accountDeactivated,
  AppError,
  conflict,
  emailDeliveryFailed,
  emailNotInDirectory,
  invalidCredentials,
  rateLimited,
  unauthenticated,
} from "../../errors/AppError.js";
import { logAuditNow, type AuditEntry } from "../../services/audit.js";
import { sendOtpEmail } from "../../services/mailer.js";
import {
  issueOtp,
  otpFailureToError,
  verifyOtp,
  type OtpFailureReason,
} from "../../services/otp.js";
import { burnPasswordCheck, verifyPassword } from "../../services/password.js";
import {
  createRefreshToken,
  revokeAllForUser,
  revokeByToken,
  rotateRefreshToken,
  signAccessToken,
  type IssuedRefreshToken,
  type RefreshMeta,
} from "../../services/tokens.js";
import { findActivePersonByEmail } from "../directory/directory.admin.repository.js";
import { toPublicUser, type PublicUser } from "../users/user.mapper.js";
import {
  createUnverifiedApplicant,
  findUserByEmail,
  findUserById,
  linkDirectoryPerson,
  markAccountActive,
  markEmailVerified,
  recordFailedLogin,
  recordSuccessfulLogin,
  type UserRecord,
} from "../users/user.repository.js";

/** What the client needs to show the code screen (Part 1 §12.1 register response). */
export interface OtpDispatch {
  email: string;
  otpExpiresAt: string;
  resendAvailableAt: string;
}

export interface SessionResult {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
  refresh: IssuedRefreshToken;
}

/** Where a request came from, for the audit trail (`auditContext(req)` supplies it). */
export type AuditRequestContext = Pick<AuditEntry, "ip" | "requestId">;

export type LoginResult =
  | { kind: "session"; session: SessionResult }
  | { kind: "password-change-required"; onboardingToken: string; user: PublicUser }
  | { kind: "otp-required"; nextStep: "otp"; dispatch: OtpDispatch };

// ---------------------------------------------------------------------------------------------
// OTP helpers
// ---------------------------------------------------------------------------------------------

/**
 * Creates a new code for `email`, emails it and returns the timings for the client.
 *
 * The code only ever travels by email. If the mail cannot be sent, the challenge is removed again
 * and the request fails, so no code exists that nobody received and the user can retry at once
 * instead of waiting out the resend cooldown.
 */
async function dispatchOtp(email: string, purpose: OtpPurpose): Promise<OtpDispatch> {
  const issued = await issueOtp(email, purpose);

  try {
    await sendOtpEmail(email, issued.code);
  } catch (error) {
    logger.error({ err: error, to: email }, "Could not send the OTP email");
    await db("otp_challenges").where({ email }).delete();
    throw emailDeliveryFailed();
  }

  return {
    email,
    otpExpiresAt: issued.expiresAt.toISOString(),
    resendAvailableAt: issued.resendAvailableAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------------------------
// Registration and email verification (Part 1 §8.3 steps 1-2)
// ---------------------------------------------------------------------------------------------

export async function register(email: string): Promise<OtpDispatch> {
  if (!isSustEmail(email)) {
    throw new AppError(
      422,
      "EMAIL_DOMAIN_NOT_ALLOWED",
      "Use your SUST email address (e.g. name@student.sust.edu)",
      [{ path: "email", message: "Use your SUST email address (e.g. name@student.sust.edu)" }],
    );
  }

  const existing = await findUserByEmail(email);
  if (existing?.isVerified) {
    throw conflict("EMAIL_TAKEN", "This email is already registered. Try logging in instead.");
  }
  if (existing && !existing.isActive) throw accountDeactivated();

  // Only people in the university directory can register (Directory D4.1). The same answer covers
  // an address that is not listed and one whose person is inactive. An account that is not an
  // applicant is not part of this flow and is left as it was.
  const requirePerson = async (): Promise<string> => {
    const person = await findActivePersonByEmail(normaliseEmail(email));
    if (!person) throw emailNotInDirectory();
    return person.id;
  };

  // A second registration of a still-unverified address just sends a fresh code.
  let user: UserRecord;
  if (!existing) {
    user = await createUnverifiedApplicant(email, await requirePerson());
  } else {
    user = existing;
    if (existing.role === "Applicant") {
      const personId = await requirePerson();
      if (!existing.directoryPersonId) await linkDirectoryPerson(existing.id, personId);
    }
  }

  if (user.isVerified) {
    throw conflict("EMAIL_TAKEN", "This email is already registered. Try logging in instead.");
  }
  if (!user.isActive) throw accountDeactivated();

  return dispatchOtp(user.email, "registration");
}

export interface VerifyResult {
  onboardingToken: string;
  user: PublicUser;
}

/**
 * Checks the code and, if it is right, marks the email verified and returns an onboarding token.
 * Code check and verification commit together; a wrong guess is committed too (the attempt
 * counter must survive) and only then turned into an error.
 */
export async function verifyEmail(email: string, code: string): Promise<VerifyResult> {
  type Outcome = { ok: true; user: UserRecord } | { ok: false; error: AppError };

  const outcome = await db.transaction(async (trx): Promise<Outcome> => {
    const otp = await verifyOtp(email, code, { trx });
    if (!otp.ok) return { ok: false, error: otpFailureToError(otp.reason) };

    const user = await findUserByEmail(email, trx, { forUpdate: true });
    if (!user) {
      // A code for an address with no account; treat it like a missing challenge.
      return { ok: false, error: otpFailureToError("no-challenge" satisfies OtpFailureReason) };
    }
    if (!user.isActive) return { ok: false, error: accountDeactivated() };

    if (user.accountState !== "active") await markAccountActive(user.id, trx);
    if (!user.isVerified) {
      // The person may have been removed from the directory since the code was sent.
      if (user.role === "Applicant") {
        const person = await findActivePersonByEmail(normaliseEmail(user.email), trx);
        if (!person) return { ok: false, error: emailNotInDirectory() };
        await linkDirectoryPerson(user.id, person.id, trx);
      }
      await markEmailVerified(user.id, trx);
    }
    return { ok: true, user: { ...user, isVerified: true } };
  });

  if (!outcome.ok) throw outcome.error;

  const { token } = signAccessToken({
    sub: outcome.user.id,
    role: outcome.user.role,
    scope: "onboarding",
    tokenVersion: outcome.user.tokenVersion,
  });
  return { onboardingToken: token, user: toPublicUser(outcome.user) };
}

/**
 * Sends a new code to an account that still needs one. Unknown and already-verified addresses get
 * the same answer without any email being sent, so this endpoint cannot be used to find out which
 * addresses are registered or to spam the owner of an active account.
 */
export async function resendOtp(email: string): Promise<OtpDispatch> {
  const user = await findUserByEmail(email);
  if (!user || (user.isVerified && user.accountState === "active") || !user.isActive) {
    const now = Date.now();
    return {
      email,
      otpExpiresAt: new Date(now + env.OTP_TTL_MINUTES * 60_000).toISOString(),
      resendAvailableAt: new Date(now + env.OTP_RESEND_COOLDOWN_SECONDS * 1000).toISOString(),
    };
  }
  if (user.role === "Applicant" && !(await findActivePersonByEmail(normaliseEmail(user.email)))) {
    throw emailNotInDirectory();
  }
  return dispatchOtp(user.email, "registration");
}

// ---------------------------------------------------------------------------------------------
// Login, refresh, logout (Part 1 §8.3, §8.4)
// ---------------------------------------------------------------------------------------------

async function startSession(user: UserRecord, meta: RefreshMeta): Promise<SessionResult> {
  const { token, expiresIn } = signAccessToken({
    sub: user.id,
    role: user.role,
    scope: "full",
    tokenVersion: user.tokenVersion,
  });
  const refresh = await createRefreshToken(user.id, meta);
  return { accessToken: token, expiresIn, user: toPublicUser(user), refresh };
}

/**
 * Part 1 §8.3, in this order: unknown email -> lock -> deactivated -> unverified or no password ->
 * password check.
 *
 * Deviation from the plan: an unverified account, or a verified one that never chose a password,
 * does NOT get an onboarding token here. The plan hands one out on a bare email address, and
 * onboarding tokens may set the password (`PUT /me/profile`), so anyone who knew an applicant's
 * email could take the account over. Instead a fresh code is emailed (`nextStep: "otp"`) and the
 * token is only issued by `POST /auth/otp/verify`, after the owner proved access to the mailbox.
 * Nothing about the account is returned either.
 */
export async function login(
  email: string,
  password: string,
  meta: RefreshMeta,
  context: AuditRequestContext = {},
): Promise<LoginResult> {
  const now = new Date();
  const user = await findUserByEmail(email);

  // Part 1 §19.2: every failed attempt is recorded. The row never holds the password; the typed
  // email is kept (it is what an admin needs to see who is being guessed at).
  const failed = (reason: string, extra: Record<string, unknown> = {}) =>
    logAuditNow({
      ...context,
      actor: null,
      action: "auth.login_failed",
      entityType: "user",
      entityId: user?.id ?? "unknown",
      after: { email: email.slice(0, 254), reason, ...extra },
    });

  if (!user) {
    await burnPasswordCheck(password); // keep unknown-email timing close to wrong-password timing
    await failed("unknown_email");
    throw invalidCredentials();
  }

  const lockedUntil = fromDbDateTime(user.lockedUntil);
  if (lockedUntil && lockedUntil.getTime() > now.getTime()) {
    await failed("account_locked");
    throw rateLimited("Too many failed login attempts. Please try again later.", {
      retryAfterSeconds: Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000)),
    });
  }

  if (!user.isActive) {
    await failed("account_deactivated");
    throw accountDeactivated();
  }

  // A reactivated account must prove its mailbox again, and a reset one starts over: either way a
  // code is sent first and the password is not even looked at.
  if (!user.isVerified || !user.passwordHash || user.accountState !== "active") {
    const dispatch = await dispatchOtp(user.email, user.isVerified ? "resume" : "registration");
    return { kind: "otp-required", nextStep: "otp", dispatch };
  }

  if (!(await verifyPassword(user.passwordHash, password))) {
    const { locked } = await recordFailedLogin(user.id, {
      maxAttempts: LOGIN_MAX_FAILED_ATTEMPTS,
      lockUntil: new Date(now.getTime() + LOGIN_LOCKOUT_MINUTES * 60_000),
    });
    await failed("wrong_password", locked ? { lockedOut: true } : {});
    throw invalidCredentials();
  }

  await recordSuccessfulLogin(user.id, now);
  await logAuditNow({
    ...context,
    actor: { id: user.id, role: user.role },
    action: "auth.login_succeeded",
    entityType: "user",
    entityId: user.id,
  });

  // The password is the one a Super Admin typed. It proves who is logging in, but it opens nothing
  // else: the person gets an onboarding token (profile and signature routes only), chooses their
  // own password there and logs in again.
  if (user.mustChangePassword) {
    const { token } = signAccessToken({
      sub: user.id,
      role: user.role,
      scope: "onboarding",
      tokenVersion: user.tokenVersion,
    });
    return { kind: "password-change-required", onboardingToken: token, user: toPublicUser(user) };
  }
  return { kind: "session", session: await startSession(user, meta) };
}

/** Rotates the refresh token and issues a new access token (Part 1 §8.4). */
export async function refreshSession(rawToken: string, meta: RefreshMeta): Promise<SessionResult> {
  const rotated = await rotateRefreshToken(rawToken, meta);

  const user = await findUserById(rotated.userId);
  if (!user || !user.isVerified) {
    await revokeAllForUser(rotated.userId);
    throw unauthenticated("Session expired. Please log in again.");
  }
  if (!user.isActive) {
    await revokeAllForUser(user.id);
    throw accountDeactivated();
  }
  if (user.accountState !== "active" || user.mustChangePassword) {
    await revokeAllForUser(user.id);
    throw unauthenticated("Session expired. Please log in again.");
  }

  const { token, expiresIn } = signAccessToken({
    sub: user.id,
    role: user.role,
    scope: "full",
    tokenVersion: user.tokenVersion,
  });
  return { accessToken: token, expiresIn, user: toPublicUser(user), refresh: rotated };
}

/** Logout: revokes this browser session's refresh-token family. A missing token is fine. */
export async function logout(
  rawToken: string | null,
  context: AuditRequestContext = {},
): Promise<void> {
  if (!rawToken) return;
  const userId = await revokeByToken(rawToken);
  if (!userId) return; // an unknown or already-removed cookie: nothing was logged out
  const user = await findUserById(userId);
  if (!user) return;
  await logAuditNow({
    ...context,
    actor: { id: user.id, role: user.role },
    action: "auth.logout",
    entityType: "user",
    entityId: user.id,
  });
}
