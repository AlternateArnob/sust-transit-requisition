import type { AccountState } from "../config/constants.js";
import type { DbExecutor } from "../db/transaction.js";
import { audit, type AuditEntry } from "./audit.js";
import { revokeAllForUser } from "./tokens.js";

// One place that ends (or resets) a person's access to an account, so deactivation, reactivation
// and a reset all end sessions the same way.

export interface RevokeOptions {
  /** What the account owes before it may be used again. Left as it is when omitted. */
  state?: AccountState;
  /** Switch the account off (`false`) or on (`true`). Left as it is when omitted. */
  isActive?: boolean;
  /** Forget the password: the person must choose a new one. */
  clearPassword?: boolean;
  /** Unlink the signature from the account. The file itself stays: stored requisitions may carry it. */
  detachSignature?: boolean;
  /** The mailbox must be proven again from the start, as for a new registration. */
  markUnverified?: boolean;
  /** Forget the mobile number of the previous holder. */
  clearMobile?: boolean;
  /** Why, for the audit row (`deactivated`, `reactivated`, `reset`). */
  reason: string;
}

type Context = Pick<AuditEntry, "actor" | "ip" | "requestId">;

/**
 * Ends every session of the account at once: the refresh tokens are revoked and `token_version`
 * goes up, so access tokens already issued are refused on their next request. Optionally also
 * clears credentials and changes the account state. Runs inside the caller's transaction and writes
 * one audit row (never a password or a hash).
 */
export async function revokeAccountAccess(
  trx: DbExecutor,
  userId: string,
  options: RevokeOptions,
  context: Context = {},
): Promise<void> {
  await revokeAllForUser(userId, { trx });

  const columns: Record<string, unknown> = {};
  if (options.state !== undefined) columns.account_state = options.state;
  if (options.isActive !== undefined) columns.is_active = options.isActive ? 1 : 0;
  if (options.clearPassword) columns.password_hash = null;
  if (options.detachSignature) columns.signature_file_id = null;
  if (options.markUnverified) columns.is_verified = 0;
  if (options.clearMobile) columns.mobile = null;

  await trx("users")
    .where({ id: userId })
    .update({ ...columns, token_version: trx.raw("token_version + 1") });

  await audit.log(trx, {
    ...context,
    action: "user.access_revoked",
    entityType: "user",
    entityId: userId,
    after: {
      reason: options.reason,
      state: options.state ?? null,
      isActive: options.isActive ?? null,
      clearedPassword: options.clearPassword === true,
      detachedSignature: options.detachSignature === true,
      markedUnverified: options.markUnverified === true,
    },
  });
}
