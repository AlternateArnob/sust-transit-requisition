import type { Knex } from "knex";

const TABLE_OPTIONS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci";

// Directory update, step D1. The university directory becomes the source of truth for who a person
// is; accounts will point at it (`users.directory_person_id`) instead of carrying copies.
//
// - `directory_units` gets a short code, and its name is unique per kind: an Office and a
//   Department may share a name.
// - `designations` and `directory_people` hold the records the Super Admin manages. The CHECK
//   constraints are a safety net for the profile rules (the service validates first): a Student
//   needs a department and a registration number, a Teacher a department and a designation, an
//   Officer an office and a designation; only students have a registration number. They avoid
//   ON DELETE/UPDATE actions on the columns they read, which MySQL does not allow together.
// - `approval_authorities` records who may recommend for a unit; rows are revoked, never deleted.
// - `directory_import_batches` keeps a CSV preview in the database until it is confirmed or expires.
//
// One change per ALTER statement: TiDB does not accept several in one.
export async function up(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE directory_units ADD COLUMN short_code VARCHAR(20) NULL");
  await knex.raw("ALTER TABLE directory_units ADD UNIQUE KEY uq_directory_short_code (short_code)");
  await knex.raw("ALTER TABLE directory_units ADD UNIQUE KEY uq_directory_kind_name (kind, name)");
  await knex.raw("ALTER TABLE directory_units DROP INDEX uq_directory_name");

  await knex.raw(`
    CREATE TABLE designations (
      id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name       VARCHAR(150) NOT NULL,
      is_active  TINYINT(1) NOT NULL DEFAULT 1,
      UNIQUE KEY uq_designations_name (name)
    ) ${TABLE_OPTIONS}
  `);

  // `email` is stored lower-case and trimmed by the service; the ci collation is a second guard.
  await knex.raw(`
    CREATE TABLE directory_people (
      id                   CHAR(36) PRIMARY KEY,
      email                VARCHAR(255) NOT NULL,
      full_name            VARCHAR(150) NOT NULL,
      profile              ENUM('Teacher','Student','Officer') NOT NULL,
      department_id        INT UNSIGNED NULL,
      office_id            INT UNSIGNED NULL,
      designation_id       INT UNSIGNED NULL,
      registration_number  VARCHAR(50) NULL,
      mobile               VARCHAR(30) NULL,
      is_active            TINYINT(1) NOT NULL DEFAULT 1,
      created_at           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_people_email (email),
      UNIQUE KEY uq_people_registration (registration_number),
      KEY ix_people_department (department_id),
      KEY ix_people_office (office_id),
      KEY ix_people_designation (designation_id),
      KEY ix_people_profile_active (profile, is_active),
      CONSTRAINT fk_people_department  FOREIGN KEY (department_id)  REFERENCES directory_units(id),
      CONSTRAINT fk_people_office      FOREIGN KEY (office_id)      REFERENCES directory_units(id),
      CONSTRAINT fk_people_designation FOREIGN KEY (designation_id) REFERENCES designations(id),
      CONSTRAINT ck_people_profile_fields CHECK (
        (profile = 'Student'
          AND department_id IS NOT NULL AND office_id IS NULL
          AND registration_number IS NOT NULL)
        OR (profile = 'Teacher'
          AND department_id IS NOT NULL AND office_id IS NULL
          AND designation_id IS NOT NULL AND registration_number IS NULL)
        OR (profile = 'Officer'
          AND office_id IS NOT NULL AND department_id IS NULL
          AND designation_id IS NOT NULL AND registration_number IS NULL)
      )
    ) ${TABLE_OPTIONS}
  `);

  await knex.raw(`
    CREATE TABLE approval_authorities (
      id              CHAR(36) PRIMARY KEY,
      person_id       CHAR(36) NOT NULL,
      authority_type  ENUM('DepartmentHead','OfficeHead') NOT NULL,
      unit_id         INT UNSIGNED NOT NULL,
      is_active       TINYINT(1) NOT NULL DEFAULT 1,
      created_by      CHAR(36) NULL,
      created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      revoked_at      DATETIME(3) NULL,
      revoked_by      CHAR(36) NULL,
      KEY ix_authority_unit (unit_id, is_active),
      KEY ix_authority_person (person_id, is_active),
      CONSTRAINT fk_authority_person     FOREIGN KEY (person_id)  REFERENCES directory_people(id),
      CONSTRAINT fk_authority_unit       FOREIGN KEY (unit_id)    REFERENCES directory_units(id),
      CONSTRAINT fk_authority_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_authority_revoked_by FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE SET NULL
    ) ${TABLE_OPTIONS}
  `);

  await knex.raw(`
    CREATE TABLE directory_import_batches (
      id          CHAR(36) PRIMARY KEY,
      created_by  CHAR(36) NULL,
      status      ENUM('pending','applied','expired') NOT NULL DEFAULT 'pending',
      payload     JSON NOT NULL,
      result      JSON NULL,
      expires_at  DATETIME(3) NOT NULL,
      created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      KEY ix_import_expires (expires_at),
      CONSTRAINT fk_import_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    ) ${TABLE_OPTIONS}
  `);

  await knex.raw("ALTER TABLE users ADD COLUMN directory_person_id CHAR(36) NULL");
  await knex.raw(
    "ALTER TABLE users ADD UNIQUE KEY uq_users_directory_person (directory_person_id)",
  );
  await knex.raw(
    "ALTER TABLE users ADD CONSTRAINT fk_users_directory_person FOREIGN KEY (directory_person_id) REFERENCES directory_people(id)",
  );
}

// Restoring UNIQUE (name) fails if two units of different kinds have gained the same name since.
export async function down(knex: Knex): Promise<void> {
  await knex.raw("ALTER TABLE users DROP FOREIGN KEY fk_users_directory_person");
  await knex.raw("ALTER TABLE users DROP INDEX uq_users_directory_person");
  await knex.raw("ALTER TABLE users DROP COLUMN directory_person_id");

  await knex.raw("DROP TABLE IF EXISTS directory_import_batches");
  await knex.raw("DROP TABLE IF EXISTS approval_authorities");
  await knex.raw("DROP TABLE IF EXISTS directory_people");
  await knex.raw("DROP TABLE IF EXISTS designations");

  await knex.raw("ALTER TABLE directory_units ADD UNIQUE KEY uq_directory_name (name)");
  await knex.raw("ALTER TABLE directory_units DROP INDEX uq_directory_kind_name");
  await knex.raw("ALTER TABLE directory_units DROP INDEX uq_directory_short_code");
  await knex.raw("ALTER TABLE directory_units DROP COLUMN short_code");
}
