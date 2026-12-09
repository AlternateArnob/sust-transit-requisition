import type { Knex } from "knex";
import { v4 as uuid } from "uuid";
import type { AccountState, ApplicantProfile, UserRole } from "../../config/constants.js";
import { db } from "../../db/knex.js";
import type { DbExecutor } from "../../db/transaction.js";

/** A row of the `users` table exactly as MySQL returns it (Part 1 §10.2). */
export interface UserRow {
  id: string;
  email: string;
  role: UserRole;
  applicant_profile: ApplicantProfile | null;
  full_name: string | null;
  mobile: string | null;
  password_hash: string | null;
  signature_file_id: string | null;
  student_reg_number: string | null;
  department: string | null;
  office: string | null;
  designation: string | null;
  head_of_department: string | null;
  head_of_office: string | null;
  directory_person_id: string | null;
  token_version: number;
  account_state: AccountState;
  created_by_admin: number;
  must_change_password: number;
  is_verified: number;
  is_active: number;
  failed_login_count: number;
  locked_until: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

/** The camelCase, boolean-typed view of a user that services work with. */
export interface UserRecord {
  id: string;
  email: string;
  role: UserRole;
  applicantProfile: ApplicantProfile | null;
  fullName: string | null;
  mobile: string | null;
  passwordHash: string | null;
  signatureFileId: string | null;
  studentRegNumber: string | null;
  department: string | null;
  office: string | null;
  designation: string | null;
  headOfDepartment: string | null;
  headOfOffice: string | null;
  directoryPersonId: string | null;
  /**
   * True when the identity fields above (name, applicant type, department, office, designation,
   * registration number) were read from the linked directory person, not from this row.
   */
  identityFromDirectory: boolean;
  tokenVersion: number;
  accountState: AccountState;
  /** Created by a Super Admin, not self-registered: its mailbox is never asked for a code. */
  createdByAdmin: boolean;
  /** The password is the one a Super Admin typed; the person must choose their own at first login. */
  mustChangePassword: boolean;
  isVerified: boolean;
  isActive: boolean;
  failedLoginCount: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The identity of a directory person, as the user loader overlays it on a linked account. */
export interface DirectoryIdentity {
  fullName: string;
  profile: ApplicantProfile;
  department: string | null;
  office: string | null;
  designation: string | null;
  registrationNumber: string | null;
}

/** The directory columns a joined query selects beside `users.*` (see `DIRECTORY_IDENTITY_COLUMNS`). */
export interface JoinedDirectoryColumns {
  dp_id: string | null;
  dp_full_name: string | null;
  dp_profile: ApplicantProfile | null;
  dp_department: string | null;
  dp_office: string | null;
  dp_designation: string | null;
  dp_registration_number: string | null;
}

/** Joins the directory person of each account, with its department, office and designation. */
export function joinDirectoryIdentity(query: Knex.QueryBuilder): Knex.QueryBuilder {
  return query
    .leftJoin("directory_people as dp", "dp.id", "users.directory_person_id")
    .leftJoin("directory_units as dp_dept", "dp_dept.id", "dp.department_id")
    .leftJoin("directory_units as dp_off", "dp_off.id", "dp.office_id")
    .leftJoin("designations as dp_desig", "dp_desig.id", "dp.designation_id");
}

export const DIRECTORY_IDENTITY_COLUMNS = [
  "dp.id as dp_id",
  "dp.full_name as dp_full_name",
  "dp.profile as dp_profile",
  "dp_dept.name as dp_department",
  "dp_off.name as dp_office",
  "dp_desig.name as dp_designation",
  "dp.registration_number as dp_registration_number",
];

/** The identity a joined row carries, or null when the account has no directory person. */
export function identityOfJoinedRow(
  row: UserRow & Partial<JoinedDirectoryColumns>,
): DirectoryIdentity | null {
  if (!row.dp_id || row.dp_full_name == null || row.dp_profile == null) return null;
  return {
    fullName: row.dp_full_name,
    profile: row.dp_profile,
    department: row.dp_department ?? null,
    office: row.dp_office ?? null,
    designation: row.dp_designation ?? null,
    registrationNumber: row.dp_registration_number ?? null,
  };
}

/** The identity of one directory person, read live (nothing about it is copied onto the account). */
async function loadDirectoryIdentity(
  personId: string,
  executor: DbExecutor,
): Promise<DirectoryIdentity | null> {
  const row = await executor<UserRow & JoinedDirectoryColumns>("directory_people as dp")
    .leftJoin("directory_units as dp_dept", "dp_dept.id", "dp.department_id")
    .leftJoin("directory_units as dp_off", "dp_off.id", "dp.office_id")
    .leftJoin("designations as dp_desig", "dp_desig.id", "dp.designation_id")
    .where("dp.id", personId)
    .first(DIRECTORY_IDENTITY_COLUMNS);
  return row ? identityOfJoinedRow(row) : null;
}

export function toUserRecord(row: UserRow, identity: DirectoryIdentity | null = null): UserRecord {
  const own = {
    applicantProfile: row.applicant_profile,
    fullName: row.full_name,
    studentRegNumber: row.student_reg_number,
    department: row.department,
    office: row.office,
    designation: row.designation,
  };
  // A linked account never uses its own copies: the directory is the one source of identity.
  const shown = identity
    ? {
        applicantProfile: identity.profile as ApplicantProfile | null,
        fullName: identity.fullName as string | null,
        studentRegNumber: identity.registrationNumber,
        department: identity.department,
        office: identity.office,
        designation: identity.designation,
      }
    : own;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    ...shown,
    mobile: row.mobile,
    passwordHash: row.password_hash,
    signatureFileId: row.signature_file_id,
    headOfDepartment: row.head_of_department,
    headOfOffice: row.head_of_office,
    directoryPersonId: row.directory_person_id,
    identityFromDirectory: identity !== null,
    tokenVersion: row.token_version,
    accountState: row.account_state,
    createdByAdmin: row.created_by_admin === 1,
    mustChangePassword: row.must_change_password === 1,
    isVerified: row.is_verified === 1,
    isActive: row.is_active === 1,
    failedLoginCount: row.failed_login_count,
    lockedUntil: row.locked_until,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Emails are stored lower-case and trimmed (Part 1 §10.2). */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

interface FindOptions {
  /** `SELECT ... FOR UPDATE`; only meaningful inside a transaction. */
  forUpdate?: boolean;
}

export async function findUserById(
  id: string,
  executor: DbExecutor = db,
  options: FindOptions = {},
): Promise<UserRecord | null> {
  const query = executor<UserRow>("users").where({ id }).first();
  if (options.forUpdate) query.forUpdate();
  const row = await query;
  return row ? withDirectoryIdentity(row, executor) : null;
}

/** `toUserRecord` plus, for a linked account, the live identity of its directory person. */
async function withDirectoryIdentity(row: UserRow, executor: DbExecutor): Promise<UserRecord> {
  const identity = row.directory_person_id
    ? await loadDirectoryIdentity(row.directory_person_id, executor)
    : null;
  return toUserRecord(row, identity);
}

export async function findUserByEmail(
  email: string,
  executor: DbExecutor = db,
  options: FindOptions = {},
): Promise<UserRecord | null> {
  const query = executor<UserRow>("users")
    .where({ email: normalizeEmail(email) })
    .first();
  if (options.forUpdate) query.forUpdate();
  const row = await query;
  return row ? withDirectoryIdentity(row, executor) : null;
}

const isDuplicateKey = (error: unknown): boolean =>
  (error as { code?: string } | null)?.code === "ER_DUP_ENTRY";

/**
 * Creates the unverified Applicant row for a new registration (Part 1 §8.3 step 1). Returns the
 * existing row instead when another request registered the same email a moment earlier.
 */
export async function createUnverifiedApplicant(
  email: string,
  directoryPersonId: string,
  executor: DbExecutor = db,
): Promise<UserRecord> {
  try {
    await executor("users").insert({
      id: uuid(),
      email: normalizeEmail(email),
      role: "Applicant",
      directory_person_id: directoryPersonId,
      is_verified: 0,
      is_active: 1,
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  const user = await findUserByEmail(email, executor);
  if (!user) throw new Error("User row vanished right after insert");
  return user;
}

/** Links an account that has no directory person yet (one registered before the directory). */
export async function linkDirectoryPerson(
  id: string,
  directoryPersonId: string,
  executor: DbExecutor = db,
): Promise<void> {
  await executor("users")
    .where({ id })
    .whereNull("directory_person_id")
    .update({ directory_person_id: directoryPersonId });
}

/** The email code was proven: whatever the account still owed (a reactivation or reset) is settled. */
export async function markAccountActive(id: string, executor: DbExecutor = db): Promise<void> {
  await executor("users").where({ id }).update({ account_state: "active" });
}

/** OTP proven: the email now belongs to this account. */
export async function markEmailVerified(id: string, executor: DbExecutor = db): Promise<void> {
  await executor("users").where({ id }).update({ is_verified: 1 });
}

/**
 * Counts one wrong password. On the `maxAttempts`-th consecutive failure the account is locked
 * until `lockUntil` and the counter starts again from zero, so the next lock needs a full set of
 * new failures. The row is locked so parallel guesses cannot all read the same count.
 */
export async function recordFailedLogin(
  id: string,
  options: { maxAttempts: number; lockUntil: Date },
): Promise<{ locked: boolean }> {
  return db.transaction(async (trx) => {
    const row = await trx<UserRow>("users").where({ id }).forUpdate().first();
    if (!row) return { locked: false };

    const failures = row.failed_login_count + 1;
    if (failures >= options.maxAttempts) {
      await trx("users")
        .where({ id })
        .update({ failed_login_count: 0, locked_until: options.lockUntil });
      return { locked: true };
    }
    await trx("users").where({ id }).update({ failed_login_count: failures });
    return { locked: false };
  });
}

/** Successful login: clears the failure counter and any expired lock, stamps `last_login_at`. */
export async function recordSuccessfulLogin(
  id: string,
  now: Date,
  executor: DbExecutor = db,
): Promise<void> {
  await executor("users")
    .where({ id })
    .update({ failed_login_count: 0, locked_until: null, last_login_at: now });
}

/** The profile columns a user may change about themselves (Part 1 §12.3). Omitted keys stay as they are. */
export interface ProfileUpdate {
  /** Left out for a linked account: its name comes from the directory. */
  fullName?: string;
  mobile: string;
  applicantProfile?: ApplicantProfile;
  department?: string | null;
  office?: string | null;
  designation?: string | null;
  studentRegNumber?: string | null;
  passwordHash?: string;
  /** Set together with a new `passwordHash` once the person has replaced the typed password. */
  clearMustChangePassword?: boolean;
}

export async function updateProfileColumns(
  id: string,
  update: ProfileUpdate,
  executor: DbExecutor = db,
): Promise<void> {
  const columns: Record<string, unknown> = { mobile: update.mobile };
  if (update.fullName !== undefined) columns.full_name = update.fullName;
  if (update.applicantProfile !== undefined) columns.applicant_profile = update.applicantProfile;
  if (update.department !== undefined) columns.department = update.department;
  if (update.office !== undefined) columns.office = update.office;
  if (update.designation !== undefined) columns.designation = update.designation;
  if (update.studentRegNumber !== undefined) columns.student_reg_number = update.studentRegNumber;
  if (update.passwordHash !== undefined) columns.password_hash = update.passwordHash;
  if (update.clearMustChangePassword) columns.must_change_password = 0;
  await executor("users").where({ id }).update(columns);
}

export async function setPasswordHash(
  id: string,
  passwordHash: string,
  executor: DbExecutor = db,
): Promise<void> {
  await executor("users")
    .where({ id })
    .update({ password_hash: passwordHash, must_change_password: 0 });
}

export async function setSignatureFileId(
  id: string,
  fileId: string | null,
  executor: DbExecutor = db,
): Promise<void> {
  await executor("users").where({ id }).update({ signature_file_id: fileId });
}
