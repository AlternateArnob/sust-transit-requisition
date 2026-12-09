import { v4 as uuid } from "uuid";
import type { UserRole } from "../../config/constants.js";
import { withTransaction } from "../../db/transaction.js";
import { buildAccountStatusMessage } from "../../domain/accountStatus.js";
import {
  conflict,
  forbidden,
  notFound,
  validation,
  type ErrorDetail,
} from "../../errors/AppError.js";
import { audit, type AuditEntry } from "../../services/audit.js";
import { syncHeadRole } from "../../services/headRole.js";
import { getFileStore } from "../../services/fileStore.js";
import { notifyUser } from "../../services/notify.js";
import { assertPasswordPolicy, hashPassword } from "../../services/password.js";
import { revokeAllForUser } from "../../services/tokens.js";
import {
  reportAuthorities,
  switchAccountOff,
  switchAccountOn,
} from "../../services/accountLifecycle.js";
import { toPage, type Page } from "../../http/pagination.js";
import { findAccountOfPerson, findPerson } from "../directory/directory.admin.repository.js";
import {
  countRequisitionsOwnedBy,
  emailBelongsToOtherUser,
  eraseUserRow,
  hasHistory,
  insertAdminCreatedApplicant,
  insertUser,
  listUsers,
  lockActiveSuperAdmins,
  updateUserColumns,
  type AdminUserColumns,
} from "./user.admin.repository.js";
import type {
  CreateUserBody,
  DeactivateUserBody,
  DeleteUserBody,
  ListUsersQuery,
  UpdateUserBody,
} from "./user.admin.schemas.js";
import { toPublicUser, type PublicUser } from "./user.mapper.js";
import { findUserByEmail, findUserById, type UserRecord } from "./user.repository.js";

// Super Admin account management (Part 1 §12.4). Every write runs in one transaction that also
// holds the audit row, the notification and the token revocation it implies.

type RequestContext = Pick<AuditEntry, "actor" | "ip" | "requestId"> & {
  actor: NonNullable<AuditEntry["actor"]>;
};

const emailTaken = () =>
  conflict("EMAIL_TAKEN", "Another account already uses this email address.");

const isDuplicateKey = (error: unknown): boolean =>
  (error as { code?: string } | null)?.code === "ER_DUP_ENTRY";

/** The fields an audit row records for a user. Never the password hash. */
function snapshot(user: UserRecord) {
  return {
    fullName: user.fullName,
    email: user.email,
    mobile: user.mobile,
    role: user.role,
    isActive: user.isActive,
  };
}

export async function list(query: ListUsersQuery): Promise<Page<PublicUser>> {
  const { rows, total } = await listUsers({
    role: query.role,
    isActive: query.isActive,
    q: query.q,
    sort: query.sort.sort,
    direction: query.sort.direction,
    page: query.page,
    pageSize: query.pageSize,
  });
  return toPage(rows.map(toPublicUser), query.page, query.pageSize, total);
}

/** Appoints a Transport Office or Super Admin account: verified and active, no OTP (§12.4). */
export async function create(ctx: RequestContext, body: CreateUserBody): Promise<PublicUser> {
  assertPasswordPolicy(body.password);
  const passwordHash = await hashPassword(body.password); // slow, so outside the transaction

  return withTransaction(async (trx) => {
    if (await findUserByEmail(body.email, trx)) throw emailTaken();

    const id = uuid();
    try {
      await insertUser(trx, {
        id,
        email: body.email,
        role: body.role,
        full_name: body.fullName,
        password_hash: passwordHash,
      });
    } catch (error) {
      if (isDuplicateKey(error)) throw emailTaken();
      throw error;
    }

    const created = (await findUserById(id, trx))!;
    await audit.log(trx, {
      ...ctx,
      action: "user.created",
      entityType: "user",
      entityId: id,
      after: snapshot(created),
    });
    return toPublicUser(created);
  });
}

const isDeadlock = (error: unknown): boolean =>
  (error as { code?: string } | null)?.code === "ER_LOCK_DEADLOCK";

/**
 * Two admins editing at once can still make InnoDB pick a deadlock victim (it rolls the victim
 * back). Running the whole edit again is safe and sees the winner's committed state.
 */
export async function update(
  ctx: RequestContext,
  targetId: string,
  body: UpdateUserBody,
): Promise<PublicUser> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await updateOnce(ctx, targetId, body);
    } catch (error) {
      if (!isDeadlock(error) || attempt >= 3) throw error;
    }
  }
}

async function updateOnce(
  ctx: RequestContext,
  targetId: string,
  body: UpdateUserBody,
): Promise<PublicUser> {
  return withTransaction(async (trx) => {
    // Lock order is always "active Super Admins, then the target", so concurrent edits queue up.
    const activeSuperAdminIds = await lockActiveSuperAdmins(trx);
    const target = await findUserById(targetId, trx, { forUpdate: true });
    if (!target) throw notFound("User not found");

    const nextRole: UserRole = body.role ?? target.role;
    const nextActive = body.isActive ?? target.isActive;
    const roleChanged = nextRole !== target.role;
    const activeChanged = nextActive !== target.isActive;

    if (target.id === ctx.actor.id && (roleChanged || activeChanged)) {
      throw forbidden("You can't change your own role or active status here.");
    }

    // Switching an account off or on is one rule everywhere (the lifecycle service); this edit only
    // keeps the safeguards in front of it.
    const removesSuperAdmin =
      target.role === "SuperAdmin" && target.isActive && (nextRole !== "SuperAdmin" || !nextActive);
    if (removesSuperAdmin && activeSuperAdminIds.length <= 1) {
      throw conflict(
        "LAST_SUPER_ADMIN",
        "This is the only active Super Admin account. Make another account an active Super Admin first.",
      );
    }

    if (body.email !== undefined && body.email !== target.email) {
      if (await emailBelongsToOtherUser(body.email, target.id, trx)) throw emailTaken();
    }

    const errors: ErrorDetail[] = [];
    // A Department Head is whoever holds an active authority (Directory D6): the role follows the
    // authorities, so it cannot be changed here. End the authorities instead.
    if (roleChanged && target.role === "DepartmentHead") {
      errors.push({
        path: "role",
        message: "A Department Head's role follows their approval authorities. End them instead.",
      });
    }
    if (body.fullName !== undefined && target.identityFromDirectory) {
      errors.push({ path: "fullName", message: "This comes from the university records." });
    }
    if (errors.length > 0) throw validation(errors);

    const columns: AdminUserColumns = {};
    if (body.fullName !== undefined && body.fullName !== target.fullName)
      columns.full_name = body.fullName;
    if (body.email !== undefined && body.email !== target.email) columns.email = body.email;
    if (body.mobile !== undefined && body.mobile !== target.mobile) columns.mobile = body.mobile;
    if (roleChanged) columns.role = nextRole;

    if (Object.keys(columns).length === 0 && !activeChanged) return toPublicUser(target);

    if (Object.keys(columns).length > 0) await updateUserColumns(trx, target.id, columns);
    // A person who holds an authority is a Department Head once the account has no system role.
    if (roleChanged && target.directoryPersonId) await syncHeadRole(trx, target.directoryPersonId);
    if (activeChanged) {
      if (nextActive) await switchAccountOn(trx, target, ctx);
      else await switchAccountOff(trx, target, ctx);
    }
    const updated = (await findUserById(target.id, trx))!;
    const before = snapshot(target);
    const after = snapshot(updated);

    const message = buildAccountStatusMessage({
      activeChanged,
      isActive: updated.isActive,
      roleChanged,
      role: updated.role,
    });
    if (message) {
      await notifyUser(trx, {
        recipientUserId: target.id,
        type: "Account Status Changed",
        message,
        linkType: "user",
        linkId: target.id,
      });
    }

    const audited = (action: string) =>
      audit.log(trx, { ...ctx, action, entityType: "user", entityId: target.id, before, after });
    if (roleChanged) await audited("user.role_changed");
    if (activeChanged) await audited(updated.isActive ? "user.reactivated" : "user.deactivated");
    const profileKeys = ["fullName", "email", "mobile"] as const;
    if (profileKeys.some((key) => before[key] !== after[key])) await audited("user.updated");

    return toPublicUser(updated);
  });
}

/**
 * Creates the account of a directory person (Q6): the Super Admin types the first password, so no
 * email code is involved and the mailbox need not exist. The account is verified, linked to the
 * person and flagged `must_change_password`: the first login only proves the typed password and
 * then asks the person to choose their own.
 */
export async function createForPerson(
  ctx: RequestContext,
  personId: string,
  password: string,
): Promise<PublicUser> {
  assertPasswordPolicy(password);
  const passwordHash = await hashPassword(password); // slow, so outside the transaction

  return withTransaction(async (trx) => {
    const person = await findPerson(personId, trx, true);
    if (!person) throw notFound("Person not found.");
    if (person.is_active !== 1) {
      throw conflict("CONFLICT", "This person is inactive. Reactivate the person first.");
    }
    if (
      (await findAccountOfPerson(trx, personId, true)) ||
      (await findUserByEmail(person.email, trx))
    ) {
      throw conflict("ACCOUNT_EXISTS", "This person already has an account.");
    }

    const id = uuid();
    try {
      await insertAdminCreatedApplicant(trx, {
        id,
        email: person.email,
        directory_person_id: personId,
        password_hash: passwordHash,
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw conflict("ACCOUNT_EXISTS", "This person already has an account.");
      }
      throw error;
    }

    const created = (await findUserById(id, trx))!;
    await audit.log(trx, {
      ...ctx,
      action: "user.created",
      entityType: "user",
      entityId: id,
      after: { ...snapshot(created), directoryPersonId: personId, createdByAdmin: true },
    });
    return toPublicUser(created);
  });
}

export interface AccountAccessReport {
  /** False when the call only reported what deactivating would do. */
  deactivated: boolean;
  user: PublicUser;
  authorities: {
    id: string;
    type: "DepartmentHead" | "OfficeHead";
    unit: { id: number; name: string };
  }[];
  waitingRequisitions: { total: number; sample: { id: string; department?: string }[] };
}

/** Never the last active Super Admin: the system must always have one. */
function assertNotLastSuperAdmin(target: UserRecord, activeSuperAdminIds: string[]): void {
  if (target.role === "SuperAdmin" && target.isActive && activeSuperAdminIds.length <= 1) {
    throw conflict(
      "LAST_SUPER_ADMIN",
      "This is the only active Super Admin account. Make another account an active Super Admin first.",
    );
  }
}

/**
 * Deactivates any account. Without `confirm` nothing changes: the answer lists the authorities that
 * would end and the requisitions waiting for them. With `confirm: true` the authorities end, the
 * account goes inactive and every session ends at once.
 */
export async function deactivate(
  ctx: RequestContext,
  targetId: string,
  body: DeactivateUserBody,
): Promise<AccountAccessReport> {
  return withTransaction(async (trx) => {
    const activeSuperAdminIds = await lockActiveSuperAdmins(trx);
    const target = await findUserById(targetId, trx, { forUpdate: true });
    if (!target) throw notFound("User not found");
    if (target.id === ctx.actor.id) throw forbidden("You can't deactivate your own account.");
    if (!target.isActive) throw conflict("CONFLICT", "This account is already inactive.");
    assertNotLastSuperAdmin(target, activeSuperAdminIds);

    const report = await reportAuthorities(trx, target.directoryPersonId);
    const shape = (deactivated: boolean, user: UserRecord): AccountAccessReport => ({
      deactivated,
      user: toPublicUser(user),
      authorities: report.authorities.map((a) => ({
        id: a.id,
        type: a.authority_type,
        unit: { id: a.unit_id, name: a.unit_name },
      })),
      waitingRequisitions: {
        total: report.waiting.total,
        sample: report.waiting.sample.map((r) => ({
          id: r.id,
          ...(r.department ? { department: r.department } : {}),
        })),
      },
    });
    if (!body.confirm) return shape(false, target);

    const { authoritiesEnded } = await switchAccountOff(trx, target, ctx, report);
    const updated = (await findUserById(target.id, trx))!;
    await notifyUser(trx, {
      recipientUserId: target.id,
      type: "Account Status Changed",
      message: buildAccountStatusMessage({
        activeChanged: true,
        isActive: false,
        roleChanged: false,
        role: updated.role,
      })!,
      linkType: "user",
      linkId: target.id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "user.deactivated",
      entityType: "user",
      entityId: target.id,
      before: snapshot(target),
      after: {
        ...snapshot(updated),
        authoritiesEnded,
        waitingRequisitions: report.waiting.total,
      },
    });
    return shape(true, updated);
  });
}

/**
 * Activates any account. A self-registered account must prove its mailbox with an email code at its
 * next login (password and signature are kept); an account a Super Admin created is activated
 * directly. An account whose directory person is inactive is refused: reactivate the person first.
 */
export async function activate(ctx: RequestContext, targetId: string): Promise<PublicUser> {
  return withTransaction(async (trx) => {
    await lockActiveSuperAdmins(trx);
    const target = await findUserById(targetId, trx, { forUpdate: true });
    if (!target) throw notFound("User not found");
    if (target.isActive) throw conflict("CONFLICT", "This account is already active.");

    await switchAccountOn(trx, target, ctx);
    const updated = (await findUserById(target.id, trx))!;
    await notifyUser(trx, {
      recipientUserId: target.id,
      type: "Account Status Changed",
      message: buildAccountStatusMessage({
        activeChanged: true,
        isActive: true,
        roleChanged: false,
        role: updated.role,
      })!,
      linkType: "user",
      linkId: target.id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "user.reactivated",
      entityType: "user",
      entityId: target.id,
      before: snapshot(target),
      after: snapshot(updated),
    });
    return toPublicUser(updated);
  });
}

export interface DeleteResult {
  /** `deleted`: nothing refers to the account, so it is gone. `erased`: it has history, so the row stays as "Deleted user". */
  outcome: "deleted" | "erased";
}

/**
 * Permanently deletes any account (Q5). The Super Admin types the account's email to confirm. An
 * account with no history is removed completely; one with history is erased (login, email, name,
 * signature link, mobile and directory link go) and the row stays as "Deleted user", so requisitions,
 * slips and approvals keep working. The directory person is never touched.
 */
export async function remove(
  ctx: RequestContext,
  targetId: string,
  body: DeleteUserBody,
): Promise<DeleteResult> {
  const { result, diskFiles } = await withTransaction(async (trx) => {
    const activeSuperAdminIds = await lockActiveSuperAdmins(trx);
    const target = await findUserById(targetId, trx, { forUpdate: true });
    if (!target) throw notFound("User not found");
    if (target.id === ctx.actor.id) throw forbidden("You can't delete your own account.");
    if (body.email !== target.email) {
      throw validation([
        { path: "email", message: "The email you typed does not match this account." },
      ]);
    }
    assertNotLastSuperAdmin(target, activeSuperAdminIds);

    const requisitions = await countRequisitionsOwnedBy(trx, target.id);
    const history = await hasHistory(trx, target.id);
    const files = await trx("files")
      .where({ owner_user_id: target.id })
      .select("id", "storage_name");
    const notifications = await trx("notifications")
      .where({ recipient_user_id: target.id })
      .count({ n: "*" })
      .first();

    let outcome: DeleteResult["outcome"];
    let diskFiles: string[] = [];
    if (!history) {
      await trx("users").where({ id: target.id }).delete(); // tokens, notifications, keys cascade
      await trx("files").where({ owner_user_id: target.id }).delete();
      diskFiles = files.map((file) => file.storage_name as string);
      outcome = "deleted";
    } else {
      await revokeAllForUser(target.id, { trx });
      await trx("notifications").where({ recipient_user_id: target.id }).delete();
      await trx("idempotency_keys").where({ user_id: target.id }).delete();
      // The signature file stays: a requisition may carry it. The nightly cleanup removes it once
      // nothing refers to it.
      await eraseUserRow(trx, target.id, `deleted-${target.id}@deleted.invalid`);
      outcome = "erased";
    }
    await trx("otp_challenges").where({ email: target.email }).delete();

    await audit.log(trx, {
      ...ctx,
      action: "user.deleted",
      entityType: "user",
      entityId: target.id,
      before: snapshot(target),
      after: {
        outcome,
        requisitions,
        files: files.length,
        notifications: Number(notifications?.n ?? 0),
      },
    });
    return { result: { outcome }, diskFiles };
  });

  // Disk files go only after the commit, so a rollback never leaves rows pointing at nothing.
  await Promise.all(diskFiles.map((name) => getFileStore().discard(name)));
  return result;
}
