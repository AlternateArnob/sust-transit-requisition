import type { Knex } from "knex";
import type { ApplicantProfile, DirectoryKind } from "../../config/constants.js";
import { db } from "../../db/knex.js";
import type { DbExecutor } from "../../db/transaction.js";
import { escapeLike, offsetFor } from "../../http/pagination.js";

// Queries of the Super Admin directory management (Requirements v3 §3.2, §4). Writes that depend
// on a unit or designation lock that row first (`forUpdate`), so deactivating it cannot race with
// a person being filed under it.

export interface UnitRow {
  id: number;
  kind: DirectoryKind;
  name: string;
  short_code: string | null;
  school: string | null;
  is_active: number;
}

export interface DesignationRow {
  id: number;
  name: string;
  is_active: number;
}

export interface PersonRow {
  id: string;
  email: string;
  full_name: string;
  profile: ApplicantProfile;
  department_id: number | null;
  office_id: number | null;
  designation_id: number | null;
  registration_number: string | null;
  mobile: string | null;
  is_active: number;
  department_name: string | null;
  office_name: string | null;
  designation_name: string | null;
  has_account: number;
}

/** The writable columns of `directory_people`. */
export interface PersonColumns {
  email: string;
  full_name: string;
  profile: ApplicantProfile;
  department_id: number | null;
  office_id: number | null;
  designation_id: number | null;
  registration_number: string | null;
  mobile: string | null;
}

export const isDuplicateKey = (error: unknown): error is { code: string; sqlMessage?: string } =>
  (error as { code?: string } | null)?.code === "ER_DUP_ENTRY";

/** Which unique index a duplicate-key error is about (MySQL names it in the message). */
export const duplicateKeyName = (error: { sqlMessage?: string }): string =>
  /for key '([^']+)'/.exec(error.sqlMessage ?? "")?.[1] ?? "";

const likeFilter = (qb: Knex.QueryBuilder, columns: string[], text: string) => {
  const like = `%${escapeLike(text)}%`;
  qb.where((inner) => {
    for (const column of columns) inner.orWhereRaw(`${column} LIKE ? ESCAPE '\\\\'`, [like]);
  });
};

// --- units -------------------------------------------------------------------------------------

export async function listUnits(
  filter: { kind?: DirectoryKind; isActive?: boolean; q?: string },
  executor: DbExecutor = db,
): Promise<UnitRow[]> {
  const query = executor<UnitRow>("directory_units");
  if (filter.kind) query.where("kind", filter.kind);
  if (filter.isActive !== undefined) query.where("is_active", filter.isActive ? 1 : 0);
  if (filter.q) likeFilter(query, ["name", "short_code"], filter.q);
  return query.orderBy("kind").orderBy("name").select("*");
}

export async function findUnit(
  id: number,
  executor: DbExecutor = db,
  lock = false,
): Promise<UnitRow | undefined> {
  const query = executor<UnitRow>("directory_units").where({ id });
  if (lock) query.forUpdate();
  return query.first();
}

export async function insertUnit(
  executor: DbExecutor,
  row: Pick<UnitRow, "kind" | "name" | "short_code" | "school">,
): Promise<number> {
  const [id] = await executor("directory_units").insert(row);
  return id as number;
}

export async function updateUnit(
  executor: DbExecutor,
  id: number,
  patch: Partial<Pick<UnitRow, "name" | "short_code" | "school" | "is_active">>,
): Promise<void> {
  if (Object.keys(patch).length > 0) await executor("directory_units").where({ id }).update(patch);
}

/** How many rows a rename changed in each place the old name was stored. */
export interface RenameCascade {
  users: number;
  heads: number;
  requisitions: number;
}

/**
 * Rewrites every stored copy of a unit's old name (Requirements v3 §9). Routing still compares
 * names as text, so a copy left behind would make a Department Head lose sight of requisitions.
 *
 * `requisitions.department` holds a department name for Students and Teachers and an office name
 * for Staff/Officers, and a department and an office may share a name (IICT), so the profile
 * decides which requisitions belong to the unit being renamed.
 */
export async function renameUnitEverywhere(
  executor: DbExecutor,
  kind: DirectoryKind,
  oldName: string,
  newName: string,
): Promise<RenameCascade> {
  const isDepartment = kind === "Department";
  const memberColumn = isDepartment ? "department" : "office";
  const headColumn = isDepartment ? "head_of_department" : "head_of_office";

  const users = await executor("users")
    .where(memberColumn, oldName)
    .update({ [memberColumn]: newName });
  const heads = await executor("users")
    .where(headColumn, oldName)
    .update({ [headColumn]: newName });
  const requisitions = await executor("requisitions")
    .where("department", oldName)
    .andWhere((byProfile) =>
      isDepartment
        ? byProfile.whereNull("applicant_profile").orWhereNot("applicant_profile", "Officer")
        : byProfile.where("applicant_profile", "Officer"),
    )
    .update({ department: newName });
  return { users, heads, requisitions };
}

// --- designations ------------------------------------------------------------------------------

export async function listDesignations(
  filter: { isActive?: boolean; q?: string },
  executor: DbExecutor = db,
): Promise<DesignationRow[]> {
  const query = executor<DesignationRow>("designations");
  if (filter.isActive !== undefined) query.where("is_active", filter.isActive ? 1 : 0);
  if (filter.q) likeFilter(query, ["name"], filter.q);
  return query.orderBy("name").select("*");
}

export async function findDesignation(
  id: number,
  executor: DbExecutor = db,
  lock = false,
): Promise<DesignationRow | undefined> {
  const query = executor<DesignationRow>("designations").where({ id });
  if (lock) query.forUpdate();
  return query.first();
}

export async function insertDesignation(executor: DbExecutor, name: string): Promise<number> {
  const [id] = await executor("designations").insert({ name });
  return id as number;
}

export async function updateDesignation(
  executor: DbExecutor,
  id: number,
  patch: Partial<Pick<DesignationRow, "name" | "is_active">>,
): Promise<void> {
  if (Object.keys(patch).length > 0) await executor("designations").where({ id }).update(patch);
}

// --- who uses a unit or a designation ----------------------------------------------------------

export interface UsageSample {
  total: number;
  items: Array<Record<string, unknown>>;
}

const SAMPLE_SIZE = 50;

/** Active people filed under a department or office, and active authorities held on it. */
export async function unitUsage(
  unitId: number,
  executor: DbExecutor,
): Promise<{ people: UsageSample; authorities: UsageSample }> {
  const peopleQuery = () =>
    executor("directory_people")
      .where("is_active", 1)
      .andWhere((qb) => qb.where("department_id", unitId).orWhere("office_id", unitId));
  const authorityQuery = () =>
    executor("approval_authorities as a")
      .join("directory_people as p", "p.id", "a.person_id")
      .where({ "a.unit_id": unitId, "a.is_active": 1 });

  const [peopleTotal] = await peopleQuery().count({ total: "*" });
  const people = await peopleQuery()
    .orderBy("full_name")
    .limit(SAMPLE_SIZE)
    .select("id", "full_name");
  const [authorityTotal] = await authorityQuery().count({ total: "*" });
  const authorities = await authorityQuery()
    .orderBy("p.full_name")
    .limit(SAMPLE_SIZE)
    .select(
      "a.id as id",
      "p.id as personId",
      "p.full_name as personName",
      "a.authority_type as type",
    );

  return {
    people: {
      total: Number(peopleTotal?.total ?? 0),
      items: people.map((row) => ({ id: row.id, fullName: row.full_name })),
    },
    authorities: { total: Number(authorityTotal?.total ?? 0), items: authorities },
  };
}

export async function designationUsage(
  designationId: number,
  executor: DbExecutor,
): Promise<UsageSample> {
  const query = () =>
    executor("directory_people").where({ designation_id: designationId, is_active: 1 });
  const [total] = await query().count({ total: "*" });
  const people = await query().orderBy("full_name").limit(SAMPLE_SIZE).select("id", "full_name");
  return {
    total: Number(total?.total ?? 0),
    items: people.map((row) => ({ id: row.id, fullName: row.full_name })),
  };
}

/**
 * Everything that still points at a department or office, ended or not: the people filed under it,
 * every approval authority ever held on it (kept as history) and the requisitions routed to it.
 * `accounts` counts the people of the first list who also have an account.
 */
export async function unitReferences(
  unitId: number,
  executor: DbExecutor,
): Promise<{
  people: UsageSample;
  authorities: UsageSample & { ended: number };
  requisitions: number;
  accounts: number;
}> {
  const peopleQuery = () =>
    executor("directory_people").andWhere((qb) =>
      qb.where("department_id", unitId).orWhere("office_id", unitId),
    );
  const authorityQuery = () =>
    executor("approval_authorities as a")
      .join("directory_people as p", "p.id", "a.person_id")
      .where("a.unit_id", unitId);

  const [peopleTotal] = await peopleQuery().count({ total: "*" });
  const people = await peopleQuery()
    .orderBy("full_name")
    .limit(SAMPLE_SIZE)
    .select("id", "full_name", "email");
  const [authorityTotal] = await authorityQuery().count({ total: "*" });
  const [endedTotal] = await authorityQuery().where("a.is_active", 0).count({ total: "*" });
  const authorities = await authorityQuery()
    .orderBy("p.full_name")
    .limit(SAMPLE_SIZE)
    .select(
      "a.id as id",
      "p.id as personId",
      "p.full_name as personName",
      "a.authority_type as type",
      "a.is_active as isActive",
    );
  const [requisitions] = await executor("requisitions")
    .where({ routing_unit_id: unitId })
    .count({ total: "*" });
  const [accounts] = await executor("users as u")
    .join("directory_people as p", "p.id", "u.directory_person_id")
    .andWhere((qb) => qb.where("p.department_id", unitId).orWhere("p.office_id", unitId))
    .count({ total: "*" });

  return {
    people: {
      total: Number(peopleTotal?.total ?? 0),
      items: people.map((row) => ({ id: row.id, fullName: row.full_name, email: row.email })),
    },
    authorities: {
      total: Number(authorityTotal?.total ?? 0),
      ended: Number(endedTotal?.total ?? 0),
      items: authorities.map((row) => ({ ...row, isActive: row.isActive === 1 })),
    },
    requisitions: Number(requisitions?.total ?? 0),
    accounts: Number(accounts?.total ?? 0),
  };
}

/** The people (active or not) filed under a designation; requisitions keep it only as text. */
export async function designationReferences(
  designationId: number,
  executor: DbExecutor,
): Promise<{ people: UsageSample; accounts: number }> {
  const query = () => executor("directory_people").where({ designation_id: designationId });
  const [total] = await query().count({ total: "*" });
  const people = await query()
    .orderBy("full_name")
    .limit(SAMPLE_SIZE)
    .select("id", "full_name", "email");
  const [accounts] = await executor("users as u")
    .join("directory_people as p", "p.id", "u.directory_person_id")
    .where("p.designation_id", designationId)
    .count({ total: "*" });
  return {
    people: {
      total: Number(total?.total ?? 0),
      items: people.map((row) => ({ id: row.id, fullName: row.full_name, email: row.email })),
    },
    accounts: Number(accounts?.total ?? 0),
  };
}

export async function deleteUnit(executor: DbExecutor, id: number): Promise<void> {
  await executor("directory_units").where({ id }).delete();
}

export async function deleteDesignation(executor: DbExecutor, id: number): Promise<void> {
  await executor("designations").where({ id }).delete();
}

// --- people ------------------------------------------------------------------------------------

const personSelect = (executor: DbExecutor) =>
  executor("directory_people as p")
    .leftJoin("directory_units as d", "d.id", "p.department_id")
    .leftJoin("directory_units as o", "o.id", "p.office_id")
    .leftJoin("designations as g", "g.id", "p.designation_id")
    .select<PersonRow[]>(
      "p.id",
      "p.email",
      "p.full_name",
      "p.profile",
      "p.department_id",
      "p.office_id",
      "p.designation_id",
      "p.registration_number",
      "p.mobile",
      "p.is_active",
      "d.name as department_name",
      "o.name as office_name",
      "g.name as designation_name",
      executor.raw(
        "EXISTS (SELECT 1 FROM users u WHERE u.directory_person_id = p.id) AS has_account",
      ),
    );

export async function findPerson(
  id: string,
  executor: DbExecutor = db,
  lock = false,
): Promise<PersonRow | undefined> {
  if (lock) {
    // `FOR UPDATE` cannot lock the outer-joined tables meaningfully, so lock the person row itself.
    await executor("directory_people").where({ id }).forUpdate().first("id");
  }
  return personSelect(executor).where("p.id", id).first();
}

export async function findPersonByEmail(
  email: string,
  executor: DbExecutor = db,
): Promise<{ id: string } | undefined> {
  return executor("directory_people").where({ email }).first("id");
}

/** The directory person with this email, only while the person is active (registration, D4). */
export async function findActivePersonByEmail(
  email: string,
  executor: DbExecutor = db,
): Promise<{ id: string } | undefined> {
  return executor("directory_people").where({ email, is_active: 1 }).first("id");
}

export async function findStudentByRegistration(
  registrationNumber: string,
  executor: DbExecutor = db,
): Promise<{ id: string } | undefined> {
  return executor("directory_people")
    .where({ registration_number: registrationNumber })
    .first("id");
}

export async function insertPerson(
  executor: DbExecutor,
  id: string,
  columns: PersonColumns,
): Promise<void> {
  await executor("directory_people").insert({ id, ...columns });
}

export async function updatePerson(
  executor: DbExecutor,
  id: string,
  columns: Partial<PersonColumns & { is_active: 0 | 1 }>,
): Promise<void> {
  if (Object.keys(columns).length > 0) {
    await executor("directory_people").where({ id }).update(columns);
  }
}

export interface PeopleFilter {
  q?: string | undefined;
  profile?: ApplicantProfile | undefined;
  unitId?: number | undefined;
  isActive?: boolean | undefined;
  page: number;
  pageSize: number;
}

export async function listPeople(
  filter: PeopleFilter,
  executor: DbExecutor = db,
): Promise<{ rows: PersonRow[]; total: number }> {
  const apply = (query: Knex.QueryBuilder) => {
    if (filter.profile) query.where("p.profile", filter.profile);
    if (filter.isActive !== undefined) query.where("p.is_active", filter.isActive ? 1 : 0);
    if (filter.unitId !== undefined) {
      query.andWhere((qb) =>
        qb.where("p.department_id", filter.unitId!).orWhere("p.office_id", filter.unitId!),
      );
    }
    if (filter.q) likeFilter(query, ["p.email", "p.full_name", "p.registration_number"], filter.q);
    return query;
  };

  const [count] = await apply(executor("directory_people as p")).count({ total: "*" });
  const rows = await apply(personSelect(executor))
    .orderBy("p.full_name")
    .orderBy("p.id")
    .limit(filter.pageSize)
    .offset(offsetFor(filter.page, filter.pageSize));
  return { rows, total: Number(count?.total ?? 0) };
}

// --- access: authorities, waiting requisitions and the account of a person (D5) ------------------

export interface PersonAuthorityRow {
  id: string;
  authority_type: "DepartmentHead" | "OfficeHead";
  unit_id: number;
  unit_name: string;
}

export async function activeAuthoritiesOfPerson(
  executor: DbExecutor,
  personId: string,
): Promise<PersonAuthorityRow[]> {
  return executor("approval_authorities as a")
    .join("directory_units as u", "u.id", "a.unit_id")
    .where({ "a.person_id": personId, "a.is_active": 1 })
    .orderBy("a.created_at")
    .select<PersonAuthorityRow[]>("a.id", "a.authority_type", "a.unit_id", "u.name as unit_name");
}

export async function endAuthorities(
  executor: DbExecutor,
  ids: string[],
  revokedBy: string,
): Promise<void> {
  if (ids.length === 0) return;
  await executor("approval_authorities")
    .whereIn("id", ids)
    .update({ is_active: 0, revoked_at: new Date(), revoked_by: revokedBy });
}

export interface WaitingRequisitions {
  total: number;
  sample: { id: string; department: string | null }[];
}

/**
 * Requisitions at "Pending Recommendation" that belong to these units: routed to the unit, or (until
 * routing is by unit everywhere) filed under the unit's name.
 */
export async function waitingRequisitions(
  executor: DbExecutor,
  units: { id: number; name: string }[],
  sampleSize = 10,
): Promise<WaitingRequisitions> {
  if (units.length === 0) return { total: 0, sample: [] };
  const base = () =>
    executor("requisitions")
      .where("status", "Pending Recommendation")
      .where((q) => {
        for (const unit of units) {
          q.orWhere("routing_unit_id", unit.id).orWhereRaw("LOWER(TRIM(department)) = ?", [
            unit.name.trim().toLowerCase(),
          ]);
        }
      });
  const total = await base().count({ n: "*" }).first();
  const sample = await base()
    .orderBy("id")
    .limit(sampleSize)
    .select<{ id: string; department: string | null }[]>("id", "department");
  return { total: Number(total?.n ?? 0), sample };
}

/** The account linked to a person, if one exists; locked when asked. */
export async function findAccountOfPerson(
  executor: DbExecutor,
  personId: string,
  lock = false,
): Promise<{ id: string; is_active: number; created_by_admin: number } | undefined> {
  const query = executor("users")
    .where({ directory_person_id: personId })
    .first<{ id: string; is_active: number; created_by_admin: number }>(
      "id",
      "is_active",
      "created_by_admin",
    );
  if (lock) query.forUpdate();
  return query;
}
