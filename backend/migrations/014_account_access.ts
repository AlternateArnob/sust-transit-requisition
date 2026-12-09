import type { Knex } from "knex";

// Directory update, step D5: ending and restoring access to an account.
//
// - `token_version` is copied into every access token. Raising it ends every token of the account
//   at once, even while the account stays active (a reset, a reactivation).
// - `account_state` says what an account still owes before it may be used again:
//     active                    nothing
//     reverification_required   reactivated: an email code is needed first (password and signature kept)
//     reset_pending             the mailbox passed to a new holder: new password, signature and code
//
// One change per ALTER statement: TiDB does not accept several in one.

export async function up(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE users ADD COLUMN token_version INT UNSIGNED NOT NULL DEFAULT 0");
  await knex.raw(
    "ALTER TABLE users ADD COLUMN account_state ENUM('active','reverification_required','reset_pending') NOT NULL DEFAULT 'active'",
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE users DROP COLUMN account_state");
  await knex.raw("ALTER TABLE users DROP COLUMN token_version");
}
