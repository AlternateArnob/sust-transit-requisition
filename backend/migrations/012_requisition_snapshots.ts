import type { Knex } from "knex";

// Directory update, step D1. A requisition keeps who asked and who recommended as they were at the
// time, so a later change of department, head or signature never rewrites history (§2.2).
//
// - The signature columns point at `files` with ON DELETE RESTRICT: a signature file that a
//   requisition refers to can never be deleted, by accident or by a cleanup job.
// - `routing_unit_id` is the department (Student, Teacher) or office (Officer) the requisition is
//   routed by; a head acts on it through an authority on that unit, not through a text match.
// - The index (routing_unit_id, status) serves the head's inbox ("waiting in my unit").
//
// Backfill, best effort, for submitted requisitions only (a draft is snapshotted when it is
// submitted): the requester's *current* e-mail, designation and signature, and the unit whose name
// equals the `department` text (an Office for Officers, a Department otherwise). It stays NULL when
// nothing matches. Nothing is written for the recommender: older recommendations carry no
// snapshot and keep showing the fields they already have.
//
// One change per ALTER statement: TiDB does not accept several in one.
const COLUMNS: Array<[name: string, definition: string]> = [
  ["requester_email", "VARCHAR(255) NULL"],
  ["requester_designation", "VARCHAR(150) NULL"],
  ["requester_signature_file_id", "CHAR(36) NULL"],
  ["routing_unit_id", "INT UNSIGNED NULL"],
  ["recommender_email", "VARCHAR(255) NULL"],
  ["recommender_department", "VARCHAR(200) NULL"],
  ["recommender_designation", "VARCHAR(150) NULL"],
  ["recommender_signature_file_id", "CHAR(36) NULL"],
  ["recommender_authority_id", "CHAR(36) NULL"],
];

const FOREIGN_KEYS: Array<[name: string, column: string, references: string]> = [
  ["fk_req_requester_sig", "requester_signature_file_id", "files(id) ON DELETE RESTRICT"],
  ["fk_req_routing_unit", "routing_unit_id", "directory_units(id)"],
  ["fk_req_recommender_sig", "recommender_signature_file_id", "files(id) ON DELETE RESTRICT"],
  ["fk_req_recommender_authority", "recommender_authority_id", "approval_authorities(id)"],
];

export async function up(knex: Knex): Promise<void> {
  for (const [name, definition] of COLUMNS) {
    await knex.raw(`ALTER TABLE requisitions ADD COLUMN ${name} ${definition}`);
  }
  for (const [name, column, references] of FOREIGN_KEYS) {
    await knex.raw(
      `ALTER TABLE requisitions ADD CONSTRAINT ${name} FOREIGN KEY (${column}) REFERENCES ${references}`,
    );
  }
  await knex.raw(
    "ALTER TABLE requisitions ADD KEY ix_req_routing_status (routing_unit_id, status)",
  );

  await knex.raw(`
    UPDATE requisitions r
      JOIN users u ON u.id = r.requester_id
       SET r.requester_email = u.email,
           r.requester_designation = u.designation,
           r.requester_signature_file_id = u.signature_file_id
     WHERE r.status <> 'Draft'
  `);
  await knex.raw(`
    UPDATE requisitions r
      JOIN directory_units du
        ON du.name = r.department
       AND du.kind = IF(r.applicant_profile = 'Officer', 'Office', 'Department')
       SET r.routing_unit_id = du.id
     WHERE r.status <> 'Draft' AND r.department IS NOT NULL
  `);
}

export async function down(knex: Knex): Promise<void> {
  // The foreign keys go first: MySQL uses (routing_unit_id, status) as the index behind
  // fk_req_routing_unit, and refuses to drop an index a foreign key still relies on.
  for (const [name] of [...FOREIGN_KEYS].reverse()) {
    await knex.raw(`ALTER TABLE requisitions DROP FOREIGN KEY ${name}`);
  }
  await knex.raw("ALTER TABLE requisitions DROP INDEX ix_req_routing_status");
  for (const [name] of [...COLUMNS].reverse()) {
    await knex.raw(`ALTER TABLE requisitions DROP COLUMN ${name}`);
  }
}
