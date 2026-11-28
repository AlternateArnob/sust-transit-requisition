import type { Knex } from "knex";

const TABLE_OPTIONS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci";

// Part 1 §7.5: `POST /requisitions` accepts an optional `Idempotency-Key` header, and the key plus
// the response are kept for 24 hours so a double click or a retry cannot create two applications.
// §10.2 has no table for this, so it is added here. A key belongs to one user (two users may pick
// the same key); `request_hash` detects a key being reused with a different request body.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE TABLE idempotency_keys (
      user_id       CHAR(36)     NOT NULL,
      idem_key      VARCHAR(100) NOT NULL,
      request_hash  CHAR(64)     NOT NULL,
      status_code   SMALLINT UNSIGNED NULL,
      response_json JSON         NULL,
      created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (user_id, idem_key),
      KEY ix_idem_created (created_at),
      CONSTRAINT fk_idem_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TABLE_OPTIONS}
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw("DROP TABLE IF EXISTS idempotency_keys");
}
