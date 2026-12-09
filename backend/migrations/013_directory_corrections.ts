import type { Knex } from "knex";

// Directory update, step D2.2: corrections to the directory after D1/D2.
//
// - A short code is unique per kind, not across all units, so the Institute of Information and
//   Communication Technology can be both an Office and a Department under the code `IICT`.
// - The Software Engineering department is removed, but only if nothing refers to it.
// - The IICT department row is added if it is missing.
//
// One change per ALTER statement: TiDB does not accept several in one.

export const IICT_NAME = "Institute of Information and Communication Technology";
export const IICT_CODE = "IICT";
export const SWE_NAME = "Software Engineering";

interface UnitRow {
  id: number;
  kind: string;
  name: string;
}

async function count(query: Knex.QueryBuilder): Promise<number> {
  const row = (await query.count({ total: "*" }).first()) as { total: number | string } | undefined;
  return Number(row?.total ?? 0);
}

/** What still points at a unit: by id (people, authorities, routing) and by name (accounts, requisitions). */
async function unitReferences(knex: Knex, unit: UnitRow): Promise<Record<string, number>> {
  const isDepartment = unit.kind === "Department";
  return {
    people: await count(
      knex("directory_people").where(isDepartment ? "department_id" : "office_id", unit.id),
    ),
    authorities: await count(knex("approval_authorities").where({ unit_id: unit.id })),
    accounts: isDepartment
      ? await count(
          knex("users").where((q) =>
            q.where({ department: unit.name }).orWhere({ head_of_department: unit.name }),
          ),
        )
      : await count(
          knex("users").where((q) =>
            q.where({ office: unit.name }).orWhere({ head_of_office: unit.name }),
          ),
        ),
    requisitions: await count(
      knex("requisitions").where((q) =>
        q
          .where({ routing_unit_id: unit.id })
          .orWhere({ department: unit.name })
          .orWhere({ recommender_department: unit.name }),
      ),
    ),
  };
}

function describeReferences(references: Record<string, number>): string {
  return Object.entries(references)
    .filter(([, total]) => total > 0)
    .map(([what, total]) => `${total} ${what}`)
    .join(", ");
}

/**
 * Deletes the Software Engineering department if it exists and nothing refers to it. Stops with a
 * clear message otherwise, so no history is touched. Exported for the tests.
 */
export async function removeSoftwareEngineeringUnit(knex: Knex): Promise<void> {
  const unit = (await knex("directory_units")
    .where({ kind: "Department", name: SWE_NAME })
    .first("id", "kind", "name")) as UnitRow | undefined;
  if (!unit) return;

  const still = describeReferences(await unitReferences(knex, unit));
  if (still) {
    throw new Error(
      `Cannot remove the "${SWE_NAME}" department: ${still} still refer to it. ` +
        "Move or remove them, then run the migration again.",
    );
  }
  await knex("directory_units").where({ id: unit.id }).delete();
}

/** Makes sure the IICT Department exists beside the IICT Office. Exported for the tests. */
export async function ensureIictDepartment(knex: Knex): Promise<void> {
  const existing = (await knex("directory_units")
    .where({ kind: "Department", name: IICT_NAME })
    .first("id", "short_code")) as { id: number; short_code: string | null } | undefined;
  if (!existing) {
    await knex("directory_units").insert({
      kind: "Department",
      name: IICT_NAME,
      school: IICT_NAME,
      short_code: IICT_CODE,
    });
  } else if (!existing.short_code) {
    await knex("directory_units").where({ id: existing.id }).update({ short_code: IICT_CODE });
  }
}

export async function up(knex: Knex): Promise<void> {
  await knex.raw(
    "ALTER TABLE directory_units ADD UNIQUE KEY uq_directory_kind_short_code (kind, short_code)",
  );
  await knex.raw("ALTER TABLE directory_units DROP INDEX uq_directory_short_code");

  await removeSoftwareEngineeringUnit(knex);
  await ensureIictDepartment(knex);
}

// The removed Software Engineering department is not brought back. The IICT Department goes
// again (if nothing refers to it), because the global short-code key cannot hold two `IICT` rows.
export async function down(knex: Knex): Promise<void> {
  const unit = (await knex("directory_units")
    .where({ kind: "Department", name: IICT_NAME })
    .first("id", "kind", "name")) as UnitRow | undefined;
  if (unit) {
    const still = describeReferences(await unitReferences(knex, unit));
    if (still) {
      throw new Error(`Cannot roll back: the "${IICT_NAME}" department is still used by ${still}.`);
    }
    await knex("directory_units").where({ id: unit.id }).delete();
  }

  await knex.raw("ALTER TABLE directory_units ADD UNIQUE KEY uq_directory_short_code (short_code)");
  await knex.raw("ALTER TABLE directory_units DROP INDEX uq_directory_kind_short_code");
}
