import type { Knex } from "knex";
import { DESIGNATION_SEEDS } from "./data/directory.js";

/** The designations of Requirements v3 §4.3. Safe to run repeatedly; existing rows are left alone. */
export async function seed(knex: Knex): Promise<void> {
  await knex("designations")
    .insert(DESIGNATION_SEEDS.map((name) => ({ name })))
    .onConflict("name")
    .ignore();
}
