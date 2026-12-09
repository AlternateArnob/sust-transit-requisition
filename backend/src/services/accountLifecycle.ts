import type { DbExecutor } from "../db/transaction.js";
import { conflict } from "../errors/AppError.js";
import {
  activeAuthoritiesOfPerson,
  endAuthorities,
  findPerson,
  waitingRequisitions,
  type PersonAuthorityRow,
  type WaitingRequisitions,
} from "../modules/directory/directory.admin.repository.js";
import { revokeAccountAccess } from "./accountAccess.js";
import type { AuditEntry } from "./audit.js";
import { syncHeadRole } from "./headRole.js";

// One rule for switching an account off or on, used by the Users page and by the directory, so both
// end sessions, authorities and waiting requisitions the same way (Directory D5.1).

type Context = Pick<AuditEntry, "actor" | "ip" | "requestId"> & {
  actor: NonNullable<AuditEntry["actor"]>;
};

export interface AuthorityReport {
  authorities: PersonAuthorityRow[];
  /** Requisitions waiting at "Pending Recommendation" in the units those authorities cover. */
  waiting: WaitingRequisitions;
}

/** What a person holds now and what is waiting for them. Nothing is changed. */
export async function reportAuthorities(
  executor: DbExecutor,
  personId: string | null,
): Promise<AuthorityReport> {
  if (!personId) return { authorities: [], waiting: { total: 0, sample: [] } };
  const authorities = await activeAuthoritiesOfPerson(executor, personId);
  const units = [
    ...new Map(authorities.map((a) => [a.unit_id, { id: a.unit_id, name: a.unit_name }])).values(),
  ];
  return { authorities, waiting: await waitingRequisitions(executor, units) };
}

export interface AccountSubject {
  id: string;
  directoryPersonId: string | null;
  createdByAdmin: boolean;
}

/**
 * Switches an account off: the person's active authorities end, the account goes inactive and every
 * session ends at once. Runs inside the caller's transaction. The caller has already checked the
 * safeguards (not yourself, not the last Super Admin).
 */
export async function switchAccountOff(
  trx: DbExecutor,
  account: AccountSubject,
  context: Context,
  report?: AuthorityReport,
): Promise<{ authoritiesEnded: number }> {
  const { authorities } = report ?? (await reportAuthorities(trx, account.directoryPersonId));
  await endAuthorities(
    trx,
    authorities.map((a) => a.id),
    context.actor.id,
  );
  // The authorities are gone, so the derived Department Head role goes with them.
  if (account.directoryPersonId) await syncHeadRole(trx, account.directoryPersonId);
  await revokeAccountAccess(trx, account.id, { isActive: false, reason: "deactivated" }, context);
  return { authoritiesEnded: authorities.length };
}

/**
 * Switches an account on. A self-registered account must prove its mailbox with an email code before
 * it can be used again (its password and signature are kept). An account a Super Admin created is
 * switched on directly, because its mailbox may not exist. An account whose directory person is
 * inactive stays off: the person is reactivated in the directory first.
 */
export async function switchAccountOn(
  trx: DbExecutor,
  account: AccountSubject,
  context: Context,
): Promise<{ needsCode: boolean }> {
  if (account.directoryPersonId) {
    const person = await findPerson(account.directoryPersonId, trx);
    if (person && person.is_active !== 1) {
      throw conflict(
        "CONFLICT",
        "This person is inactive in the directory. Reactivate the person first.",
      );
    }
  }
  const needsCode = !account.createdByAdmin;
  await revokeAccountAccess(
    trx,
    account.id,
    {
      isActive: true,
      ...(needsCode ? { state: "reverification_required" as const } : {}),
      reason: "reactivated",
    },
    context,
  );
  return { needsCode };
}
