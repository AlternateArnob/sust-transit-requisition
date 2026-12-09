import { v4 as uuid } from "uuid";
import { env } from "../../config/env.js";
import { withTransaction } from "../../db/transaction.js";
import { AppError, unauthenticated, validation, type ErrorDetail } from "../../errors/AppError.js";
import {
  AFFILIATION_FIELDS,
  needsApplicantProfile,
  pickAffiliation,
  type AffiliationField,
} from "../../domain/onboarding.js";
import { audit, type AuditEntry } from "../../services/audit.js";
import { detectFileType, sanitizeOriginalName } from "../../services/fileStorage.js";
import { getFileStore } from "../../services/fileStore.js";
import {
  checkPasswordPolicy,
  hashPassword,
  assertPasswordPolicy,
  verifyPassword,
} from "../../services/password.js";
import { revokeAllForUser } from "../../services/tokens.js";
import { resolveUnitName } from "../directory/directory.service.js";
import { insertFile } from "../files/file.repository.js";
import { signatureUrlFor } from "./user.mapper.js";
import {
  findUserById,
  setPasswordHash,
  setSignatureFileId,
  updateProfileColumns,
  type UserRecord,
} from "./user.repository.js";
import type { ChangePasswordBody, UpdateProfileBody } from "./profile.schemas.js";

// Own-profile use cases (Part 1 §12.3): complete or update the profile, upload the signature and
// change the password. Each one runs in a single transaction with the user row locked, so two
// parallel submissions cannot interleave.

/** Who is acting and from where, for the audit rows (`auditContext(req)`). Optional for direct callers. */
export type ProfileAuditContext = Pick<AuditEntry, "actor" | "ip" | "requestId">;

const notVerified = () =>
  new AppError(403, "ACCOUNT_NOT_VERIFIED", "Verify your email to continue.");

const REQUIRED_MESSAGE: Record<AffiliationField, string> = {
  department: "Department is required.",
  office: "Office is required.",
  designation: "Designation is required.",
  studentRegNumber: "Registration number is required.",
};

/** Fields only profile-holding roles (Applicant, DepartmentHead) may set. */
const APPLICANT_ONLY_FIELDS = [
  "applicantProfile",
  "department",
  "office",
  "designation",
  "studentRegNumber",
] as const;

const given = (value: string | undefined): boolean => value !== undefined && value.trim() !== "";

/** What a linked account may not send: its identity is the university's record. */
const DIRECTORY_IDENTITY_FIELDS = [
  "fullName",
  "applicantProfile",
  "department",
  "office",
  "designation",
  "studentRegNumber",
] as const;

/** Omitted keeps the stored value; anything sent (even blank) replaces it. */
const pick = (provided: string | undefined, stored: string | null): string | null =>
  provided !== undefined ? provided : stored;

/**
 * `PUT /me/profile`. An account linked to the university directory takes only `mobile` and, the
 * first time, `password` (plus the signature, which has its own endpoint): any identity field in
 * the body is refused, because name, type, department, office, designation and registration
 * number come from the directory. An account with no directory link (an older applicant account)
 * still fills in the full applicant profile; its `headOfDepartment` / `headOfOffice` scope is never
 * editable here. Transport Office and Super Admin accounts may only change name and mobile. A
 * password may be set here only while the account has none (first-time completion) or while it
 * still has the one a Super Admin typed (it must then be replaced); afterwards
 * `PUT /me/password` is the only way.
 */
export async function updateProfile(
  userId: string,
  input: UpdateProfileBody,
  context: ProfileAuditContext = {},
): Promise<UserRecord> {
  // The slow hash is computed before the transaction so the user row is not locked meanwhile.
  const newPassword = input.password ? input.password : undefined;
  const passwordProblem = newPassword ? checkPasswordPolicy(newPassword) : null;
  const passwordHash = newPassword && !passwordProblem ? await hashPassword(newPassword) : null;

  return withTransaction(async (trx) => {
    const user = await findUserById(userId, trx, { forUpdate: true });
    if (!user) throw unauthenticated("Account no longer exists");
    if (!user.isVerified) throw notVerified();

    const errors: ErrorDetail[] = [];

    // --- password: required once, then only through /me/password -----------------------------
    if (user.passwordHash === null) {
      if (!newPassword) errors.push({ path: "password", message: "Password is required." });
      else if (passwordProblem) errors.push({ path: "password", message: passwordProblem });
    } else if (user.mustChangePassword) {
      // A Super Admin typed this password. The person got here by proving it at login, and now
      // replaces it with their own.
      if (!newPassword) errors.push({ path: "password", message: "Choose your own password." });
      else if (passwordProblem) errors.push({ path: "password", message: passwordProblem });
      else if (await verifyPassword(user.passwordHash, newPassword)) {
        errors.push({
          path: "password",
          message: "Choose a password different from the one you were given.",
        });
      }
    } else if (newPassword) {
      errors.push({
        path: "password",
        message:
          "To change your password, use the change-password form (it asks for your current password).",
      });
    }

    let affiliation: Record<AffiliationField, string | null> | null = null;
    let applicantProfile: UserRecord["applicantProfile"] = null;

    if (user.identityFromDirectory) {
      for (const field of DIRECTORY_IDENTITY_FIELDS) {
        if (input[field] !== undefined) {
          errors.push({ path: field, message: "This comes from the university records." });
        }
      }
      if (needsApplicantProfile(user.role) && user.signatureFileId === null) {
        errors.push({ path: "signature", message: "Signature is required." });
      }
    } else if (!given(input.fullName)) {
      errors.push({ path: "fullName", message: "Full name is required." });
    }

    if (user.identityFromDirectory) {
      // Nothing else to check: the directory already supplies a complete identity.
    } else if (needsApplicantProfile(user.role)) {
      applicantProfile = input.applicantProfile ?? user.applicantProfile;
      if (!applicantProfile) {
        errors.push({ path: "applicantProfile", message: "Select your applicant type." });
      } else {
        affiliation = pickAffiliation(applicantProfile, {
          department: pick(input.department, user.department),
          office: pick(input.office, user.office),
          designation: pick(input.designation, user.designation),
          studentRegNumber: pick(input.studentRegNumber, user.studentRegNumber),
        });
        for (const field of AFFILIATION_FIELDS[applicantProfile]) {
          if (!affiliation[field]) errors.push({ path: field, message: REQUIRED_MESSAGE[field] });
        }
        // Names must match the directory: recommendation routing compares them as exact strings.
        if (affiliation.department) {
          const name = await resolveUnitName("Department", affiliation.department, trx);
          if (name) affiliation.department = name;
          else errors.push({ path: "department", message: "Select a department from the list." });
        }
        if (affiliation.office) {
          const name = await resolveUnitName("Office", affiliation.office, trx);
          if (name) affiliation.office = name;
          else errors.push({ path: "office", message: "Select an office from the list." });
        }
      }
      if (user.signatureFileId === null) {
        errors.push({ path: "signature", message: "Signature is required." });
      }
    } else {
      for (const field of APPLICANT_ONLY_FIELDS) {
        if (given(input[field])) {
          errors.push({ path: field, message: "This field cannot be changed for your role." });
        }
      }
    }

    if (errors.length > 0) throw validation(errors);

    await updateProfileColumns(
      user.id,
      {
        ...(user.identityFromDirectory ? {} : { fullName: input.fullName as string }),
        mobile: input.mobile,
        ...(affiliation && applicantProfile ? { applicantProfile, ...affiliation } : {}),
        ...(passwordHash ? { passwordHash, clearMustChangePassword: true } : {}),
      },
      trx,
    );
    // Choosing the first password is a credential change, so it is on the record (never the value).
    if (passwordHash) {
      await audit.log(trx, {
        ...context,
        action: "user.password_set",
        entityType: "user",
        entityId: user.id,
      });
    }
    const updated = await findUserById(user.id, trx);
    if (!updated) throw new Error("User row vanished during a profile update");
    return updated;
  });
}

export interface SignatureUpload {
  buffer: Buffer;
  /** Name the browser gave the file; stored for display only. */
  originalName?: string;
}

/**
 * `POST /me/signature`. Checks the bytes (PNG or JPEG, within the size limit), stores them under
 * a random name and points the user at the new file. The previous file is kept, because a
 * requisition or approval signed with it refers to it (the orphan cleanup removes it once nothing
 * does). The new file is removed again if the database step fails.
 */
export async function replaceSignature(
  userId: string,
  upload: SignatureUpload,
): Promise<{ hasSignature: true; signatureUrl: string }> {
  if (upload.buffer.length > env.MAX_SIGNATURE_BYTES) {
    throw new AppError(413, "PAYLOAD_TOO_LARGE", "The signature image is too large.", {
      maxBytes: env.MAX_SIGNATURE_BYTES,
    });
  }
  const detected = detectFileType(upload.buffer);
  if (!detected || detected.kind === "pdf") {
    throw validation([{ path: "file", message: "The signature must be a PNG or JPEG image." }]);
  }

  const store = getFileStore();
  const written = await store.stage(upload.buffer, detected);
  const fileId = uuid();

  try {
    await withTransaction(async (trx) => {
      const user = await findUserById(userId, trx, { forUpdate: true });
      if (!user) throw unauthenticated("Account no longer exists");
      if (!user.isVerified) throw notVerified();

      await insertFile(
        {
          id: fileId,
          owner_user_id: user.id,
          purpose: "signature",
          original_name: sanitizeOriginalName(upload.originalName, `signature.${detected.ext}`),
          mime_type: detected.mime,
          size_bytes: written.sizeBytes,
          storage_name: written.storageName,
          sha256: written.sha256,
        },
        trx,
      );
      await store.persist(trx, fileId, written);
      // The previous file is kept: a requisition or an approval that was signed with it refers to
      // it for good (snapshots, Directory D1). The nightly orphan cleanup removes it later if
      // nothing refers to it.
      await setSignatureFileId(user.id, fileId, trx);
    });
  } catch (error) {
    await store.discard(written.storageName);
    throw error;
  }

  return { hasSignature: true, signatureUrl: signatureUrlFor(fileId) };
}

/**
 * `PUT /me/password`. Needs the current password. All refresh tokens are revoked, so other
 * devices (and an attacker holding a stolen cookie) are signed out; the access token in use
 * keeps working until it expires, at most `JWT_ACCESS_TTL`.
 */
export async function changePassword(
  userId: string,
  input: ChangePasswordBody,
  context: ProfileAuditContext = {},
): Promise<void> {
  assertPasswordPolicy(input.newPassword, "newPassword");

  await withTransaction(async (trx) => {
    const user = await findUserById(userId, trx, { forUpdate: true });
    if (!user) throw unauthenticated("Account no longer exists");

    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw validation([{ path: "currentPassword", message: "Current password is incorrect." }]);
    }
    if (input.newPassword === input.currentPassword) {
      throw validation([
        {
          path: "newPassword",
          message: "New password must be different from the current password.",
        },
      ]);
    }

    await setPasswordHash(user.id, await hashPassword(input.newPassword), trx);
    await revokeAllForUser(user.id, { trx });
    await audit.log(trx, {
      ...context,
      action: "user.password_changed",
      entityType: "user",
      entityId: user.id,
    });
  });
}
