import type { Knex } from "knex";

// Directory update, step D5.1: accounts the Super Admin creates.
//
// - `created_by_admin` marks an account that was not self-registered. Its mailbox may not exist, so
//   it is never asked for an email code (reactivation goes straight back to `active`). Existing
//   Transport Office and Super Admin accounts were appointed by a Super Admin, so they are marked too.
// - `must_change_password` is set while the password is the one the Super Admin typed: the first
//   login only hands out an onboarding token, and the person must choose their own password.
//
// One change per ALTER statement: TiDB does not accept several in one.

export async function up(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE users ADD COLUMN created_by_admin TINYINT(1) NOT NULL DEFAULT 0");
  await knex.raw("ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0");
  await knex.raw(
    "UPDATE users SET created_by_admin = 1 WHERE role IN ('SuperAdmin','TransportInCharge','TransportAdministrator')",
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE users DROP COLUMN must_change_password");
  await knex.raw("ALTER TABLE users DROP COLUMN created_by_admin");
}
