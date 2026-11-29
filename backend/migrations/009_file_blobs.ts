import type { Knex } from "knex";

const TABLE_OPTIONS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci";

// File bytes for `STORAGE_DRIVER=db`. Free hosts such as Render wipe the local disk on every
// restart, so uploads (signatures, supporting documents) must live in the database there. The
// `files` row keeps the metadata exactly as before; the bytes sit here, one row per file. Deleting
// the `files` row deletes its bytes (ON DELETE CASCADE), so no orphan blob can exist. With the
// default `STORAGE_DRIVER=disk` this table simply stays empty.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE TABLE file_blobs (
      file_id  CHAR(36)  NOT NULL PRIMARY KEY,
      content  LONGBLOB  NOT NULL,
      CONSTRAINT fk_file_blobs_file FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
    ) ${TABLE_OPTIONS}
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw("DROP TABLE IF EXISTS file_blobs");
}
