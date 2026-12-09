import type { Knex } from "knex";
import { DEPARTMENT_SEEDS, OFFICE_SEEDS, OFFICE_SHORT_CODES } from "./data/directory.js";

/**
 * Departments and offices (Part 1 §16.1). Safe to run repeatedly: an existing unit keeps its
 * `is_active`, and a short code is only filled in where the unit has none, so a code someone
 * changed in the Super Admin screen is never put back.
 */
export async function seed(knex: Knex): Promise<void> {
  const rows = [
    ...DEPARTMENT_SEEDS.map((unit) => ({
      kind: "Department",
      name: unit.name,
      school: unit.school,
    })),
    ...OFFICE_SEEDS.map((name) => ({ kind: "Office", name, school: null })),
  ];
  await knex("directory_units").insert(rows).onConflict(["kind", "name"]).merge(["school"]);

  const codes = [
    ...DEPARTMENT_SEEDS.flatMap((unit) =>
      unit.shortCode ? [{ kind: "Department", name: unit.name, code: unit.shortCode }] : [],
    ),
    ...Object.entries(OFFICE_SHORT_CODES).map(([name, code]) => ({ kind: "Office", name, code })),
  ];
  for (const { kind, name, code } of codes) {
    try {
      await knex("directory_units").where({ kind, name }).whereNull("short_code").update({
        short_code: code,
      });
    } catch (error) {
      // The code is already used by another unit; leave the choice to the Super Admin.
      if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
    }
  }
}
