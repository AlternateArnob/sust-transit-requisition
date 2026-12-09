import { v4 as uuid } from "uuid";
import type { ApplicantProfile } from "../../config/constants.js";
import { withTransaction, type Trx } from "../../db/transaction.js";
import { validatePersonInput } from "../../domain/directoryRules.js";
import { conflict, notFound, validation, type ErrorDetail } from "../../errors/AppError.js";
import { toPage, type Page } from "../../http/pagination.js";
import { revokeAccountAccess } from "../../services/accountAccess.js";
import { reportAuthorities } from "../../services/accountLifecycle.js";
import { audit, type AuditEntry } from "../../services/audit.js";
import { syncHeadRole } from "../../services/headRole.js";
import * as repo from "./directory.admin.repository.js";
import type {
  CreateDesignationBody,
  CreatePersonBody,
  CreateUnitBody,
  DeactivatePersonBody,
  ListDesignationsQuery,
  ListPeopleQuery,
  ListUnitsQuery,
  ResetAccountBody,
  UpdateDesignationBody,
  UpdatePersonBody,
  UpdateUnitBody,
} from "./directory.schemas.js";

// Super Admin management of units, designations and people (Requirements v3 §3.2, §4, §17).
// Every write is one transaction with its audit row.

type RequestContext = Pick<AuditEntry, "actor" | "ip" | "requestId"> & {
  actor: NonNullable<AuditEntry["actor"]>;
};

// --- shapes the API returns --------------------------------------------------------------------

export interface PublicUnit {
  id: number;
  kind: "Department" | "Office";
  name: string;
  shortCode?: string;
  school?: string;
  isActive: boolean;
}

export interface PublicDesignation {
  id: number;
  name: string;
  isActive: boolean;
}

export interface PublicPerson {
  id: string;
  email: string;
  fullName: string;
  profile: ApplicantProfile;
  department?: { id: number; name: string };
  office?: { id: number; name: string };
  designation?: { id: number; name: string };
  registrationNumber?: string;
  mobile?: string;
  isActive: boolean;
  /** True once the person has registered an account. */
  hasAccount: boolean;
}

const toUnit = (row: repo.UnitRow): PublicUnit => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  ...(row.short_code ? { shortCode: row.short_code } : {}),
  ...(row.school ? { school: row.school } : {}),
  isActive: row.is_active === 1,
});

const toDesignation = (row: repo.DesignationRow): PublicDesignation => ({
  id: row.id,
  name: row.name,
  isActive: row.is_active === 1,
});

export const toPerson = (row: repo.PersonRow): PublicPerson => ({
  id: row.id,
  email: row.email,
  fullName: row.full_name,
  profile: row.profile,
  ...(row.department_id !== null && row.department_name
    ? { department: { id: row.department_id, name: row.department_name } }
    : {}),
  ...(row.office_id !== null && row.office_name
    ? { office: { id: row.office_id, name: row.office_name } }
    : {}),
  ...(row.designation_id !== null && row.designation_name
    ? { designation: { id: row.designation_id, name: row.designation_name } }
    : {}),
  ...(row.registration_number ? { registrationNumber: row.registration_number } : {}),
  ...(row.mobile ? { mobile: row.mobile } : {}),
  isActive: row.is_active === 1,
  hasAccount: Number(row.has_account) === 1,
});

/** What the audit row records for a person: no phone number, only whether there is one. */
const personAudit = (person: PublicPerson) => ({
  email: person.email,
  fullName: person.fullName,
  profile: person.profile,
  departmentId: person.department?.id ?? null,
  officeId: person.office?.id ?? null,
  designationId: person.designation?.id ?? null,
  registrationNumber: person.registrationNumber ?? null,
  hasMobile: person.mobile !== undefined,
  isActive: person.isActive,
});

const unitAudit = (unit: PublicUnit) => ({
  kind: unit.kind,
  name: unit.name,
  shortCode: unit.shortCode ?? null,
  school: unit.school ?? null,
  isActive: unit.isActive,
});

const kindLabel = (kind: string) => kind.toLowerCase();

// --- units -------------------------------------------------------------------------------------

export async function listUnits(query: ListUnitsQuery): Promise<{ data: PublicUnit[] }> {
  const rows = await repo.listUnits(query);
  return { data: rows.map(toUnit) };
}

function unitDuplicate(error: unknown, kind: string): never {
  if (repo.isDuplicateKey(error)) {
    const key = repo.duplicateKeyName(error);
    if (key.includes("short_code")) {
      throw conflict("CONFLICT", `Another ${kindLabel(kind)} already uses this short code.`);
    }
    throw conflict("CONFLICT", `A ${kindLabel(kind)} with this name already exists.`);
  }
  throw error;
}

export async function createUnit(ctx: RequestContext, body: CreateUnitBody): Promise<PublicUnit> {
  return withTransaction(async (trx) => {
    let id: number;
    try {
      id = await repo.insertUnit(trx, {
        kind: body.kind,
        name: body.name,
        short_code: body.shortCode ?? null,
        school: body.school ?? null,
      });
    } catch (error) {
      return unitDuplicate(error, body.kind);
    }
    const unit = toUnit((await repo.findUnit(id, trx))!);
    await audit.log(trx, {
      ...ctx,
      action: "directory.unit_created",
      entityType: "directory_unit",
      entityId: String(id),
      after: unitAudit(unit),
    });
    return unit;
  });
}

export async function updateUnit(
  ctx: RequestContext,
  id: number,
  body: UpdateUnitBody,
): Promise<PublicUnit> {
  return withTransaction(async (trx) => {
    const row = await repo.findUnit(id, trx, true);
    if (!row) throw notFound("Department or office not found.");
    const before = toUnit(row);

    if (body.isActive === false && row.is_active === 1) {
      const usage = await repo.unitUsage(id, trx);
      if (usage.people.total > 0 || usage.authorities.total > 0) {
        throw conflict(
          "DIRECTORY_ITEM_IN_USE",
          `This ${kindLabel(row.kind)} is still used by active people or authorities. Move or end them first.`,
          { people: usage.people, authorities: usage.authorities },
        );
      }
    }

    const renamed = body.name !== undefined && body.name !== row.name;

    try {
      await repo.updateUnit(trx, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.shortCode !== undefined ? { short_code: body.shortCode } : {}),
        ...(body.school !== undefined ? { school: body.school } : {}),
        ...(body.isActive !== undefined ? { is_active: body.isActive ? 1 : 0 } : {}),
      });
    } catch (error) {
      return unitDuplicate(error, row.kind);
    }

    // Same transaction and same locked unit row: the new name and every copy of the old one change
    // together or not at all.
    const cascade = renamed
      ? await repo.renameUnitEverywhere(trx, row.kind, row.name, body.name!)
      : undefined;

    const after = toUnit((await repo.findUnit(id, trx))!);
    if (JSON.stringify(unitAudit(before)) !== JSON.stringify(unitAudit(after))) {
      const activeChanged = before.isActive !== after.isActive;
      await audit.log(trx, {
        ...ctx,
        action: renamed
          ? "directory.unit_renamed"
          : activeChanged
            ? after.isActive
              ? "directory.unit_reactivated"
              : "directory.unit_deactivated"
            : "directory.unit_updated",
        entityType: "directory_unit",
        entityId: String(id),
        before: unitAudit(before),
        after: { ...unitAudit(after), ...(cascade ? { cascade } : {}) },
      });
    }
    return after;
  });
}

/** What `DIRECTORY_ITEM_IN_USE` carries when a delete is refused. */
const countOf = (total: number, one: string, many: string) =>
  `${total} ${total === 1 ? one : many}`;

function unitDeleteMessage(
  kind: string,
  refs: Awaited<ReturnType<typeof repo.unitReferences>>,
): string {
  const label = kindLabel(kind);
  const ended = refs.authorities.ended;
  if (refs.requisitions > 0 || ended > 0) {
    return `Old records (requisitions or ended approval authorities) refer to this ${label}, so it cannot be deleted. Deactivate it instead.`;
  }
  const parts: string[] = [];
  if (refs.people.total > 0) parts.push(countOf(refs.people.total, "person", "people"));
  if (refs.authorities.total > 0) {
    parts.push(countOf(refs.authorities.total, "approval authority", "approval authorities"));
  }
  const todo =
    refs.people.total > 0 && refs.authorities.total > 0
      ? `Move the people to another ${label} and end the authorities first`
      : refs.people.total > 0
        ? `Move them to another ${label} first`
        : "End them first";
  return `This ${label} has ${parts.join(" and ")}. ${todo}, then delete it.`;
}

/** Deletes a department or office that nothing refers to (Super Admin). */
export async function deleteUnit(ctx: RequestContext, id: number): Promise<void> {
  await withTransaction(async (trx) => {
    // The unit row stays locked, so nobody can be filed under it while this runs.
    const row = await repo.findUnit(id, trx, true);
    if (!row) throw notFound("Department or office not found.");

    const refs = await repo.unitReferences(id, trx);
    if (
      refs.people.total > 0 ||
      refs.authorities.total > 0 ||
      refs.requisitions > 0 ||
      refs.accounts > 0
    ) {
      throw conflict("DIRECTORY_ITEM_IN_USE", unitDeleteMessage(row.kind, refs), {
        people: refs.people,
        authorities: refs.authorities,
        requisitions: { total: refs.requisitions },
        accounts: { total: refs.accounts },
      });
    }

    await repo.deleteUnit(trx, id);
    await audit.log(trx, {
      ...ctx,
      action: "directory.unit_deleted",
      entityType: "directory_unit",
      entityId: String(id),
      before: unitAudit(toUnit(row)),
    });
  });
}

// --- designations ------------------------------------------------------------------------------

export async function listDesignations(
  query: ListDesignationsQuery,
): Promise<{ data: PublicDesignation[] }> {
  return { data: (await repo.listDesignations(query)).map(toDesignation) };
}

function designationDuplicate(error: unknown): never {
  if (repo.isDuplicateKey(error)) {
    throw conflict("CONFLICT", "A designation with this name already exists.");
  }
  throw error;
}

export async function createDesignation(
  ctx: RequestContext,
  body: CreateDesignationBody,
): Promise<PublicDesignation> {
  return withTransaction(async (trx) => {
    let id: number;
    try {
      id = await repo.insertDesignation(trx, body.name);
    } catch (error) {
      return designationDuplicate(error);
    }
    const created = toDesignation((await repo.findDesignation(id, trx))!);
    await audit.log(trx, {
      ...ctx,
      action: "directory.designation_created",
      entityType: "designation",
      entityId: String(id),
      after: created,
    });
    return created;
  });
}

export async function updateDesignation(
  ctx: RequestContext,
  id: number,
  body: UpdateDesignationBody,
): Promise<PublicDesignation> {
  return withTransaction(async (trx) => {
    const row = await repo.findDesignation(id, trx, true);
    if (!row) throw notFound("Designation not found.");
    const before = toDesignation(row);

    if (body.isActive === false && row.is_active === 1) {
      const usage = await repo.designationUsage(id, trx);
      if (usage.total > 0) {
        throw conflict(
          "DIRECTORY_ITEM_IN_USE",
          "This designation is still used by active people. Change their designation first.",
          { people: usage, authorities: { total: 0, items: [] } },
        );
      }
    }

    try {
      await repo.updateDesignation(trx, id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.isActive !== undefined ? { is_active: body.isActive ? 1 : 0 } : {}),
      });
    } catch (error) {
      return designationDuplicate(error);
    }

    const after = toDesignation((await repo.findDesignation(id, trx))!);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      const activeChanged = before.isActive !== after.isActive;
      await audit.log(trx, {
        ...ctx,
        action: activeChanged
          ? after.isActive
            ? "directory.designation_reactivated"
            : "directory.designation_deactivated"
          : "directory.designation_updated",
        entityType: "designation",
        entityId: String(id),
        before,
        after,
      });
    }
    return after;
  });
}

/** Deletes a designation that no person has (Super Admin). */
export async function deleteDesignation(ctx: RequestContext, id: number): Promise<void> {
  await withTransaction(async (trx) => {
    const row = await repo.findDesignation(id, trx, true);
    if (!row) throw notFound("Designation not found.");

    const refs = await repo.designationReferences(id, trx);
    if (refs.people.total > 0) {
      throw conflict(
        "DIRECTORY_ITEM_IN_USE",
        `This designation has ${countOf(refs.people.total, "person", "people")}. Change their designation first, then delete it.`,
        {
          people: refs.people,
          authorities: { total: 0, items: [], ended: 0 },
          requisitions: { total: 0 },
          accounts: { total: refs.accounts },
        },
      );
    }

    await repo.deleteDesignation(trx, id);
    await audit.log(trx, {
      ...ctx,
      action: "directory.designation_deleted",
      entityType: "designation",
      entityId: String(id),
      before: toDesignation(row),
    });
  });
}

// --- people ------------------------------------------------------------------------------------

export async function listPeople(query: ListPeopleQuery): Promise<Page<PublicPerson>> {
  const { rows, total } = await repo.listPeople(query);
  return toPage(rows.map(toPerson), query.page, query.pageSize, total);
}

export async function getPerson(id: string): Promise<PublicPerson> {
  const row = await repo.findPerson(id);
  if (!row) throw notFound("Person not found.");
  return toPerson(row);
}

interface PersonReferences {
  departmentId: number | null;
  officeId: number | null;
  designationId: number | null;
}

/**
 * The unit and designation must exist and be of the right kind, and (only when they are being
 * set, not when they stay as they were) be active. Locks each row, so a concurrent deactivation
 * waits for this transaction.
 */
async function checkReferences(
  trx: Trx,
  next: PersonReferences,
  previous: PersonReferences | null,
): Promise<ErrorDetail[]> {
  const errors: ErrorDetail[] = [];
  const unit = async (
    path: "departmentId" | "officeId",
    kind: "Department" | "Office",
  ): Promise<void> => {
    const id = next[path];
    if (id === null) return;
    const row = await repo.findUnit(id, trx, true);
    if (!row || row.kind !== kind) {
      errors.push({ path, message: `Unknown ${kindLabel(kind)}.` });
    } else if (row.is_active !== 1 && previous?.[path] !== id) {
      errors.push({ path, message: `This ${kindLabel(kind)} is not active.` });
    }
  };
  await unit("departmentId", "Department");
  await unit("officeId", "Office");

  if (next.designationId !== null) {
    const row = await repo.findDesignation(next.designationId, trx, true);
    if (!row) errors.push({ path: "designationId", message: "Unknown designation." });
    else if (row.is_active !== 1 && previous?.designationId !== next.designationId) {
      errors.push({ path: "designationId", message: "This designation is not active." });
    }
  }
  return errors;
}

function personDuplicate(error: unknown): never {
  if (repo.isDuplicateKey(error)) {
    const key = repo.duplicateKeyName(error);
    if (key.includes("uq_people_registration")) throw registrationTaken();
    if (key.includes("uq_people_email")) throw emailTaken();
  }
  throw error;
}

const emailTaken = () =>
  conflict("EMAIL_TAKEN", "A person with this email address is already in the directory.");
const registrationTaken = () =>
  conflict("REGISTRATION_NUMBER_TAKEN", "Another student already has this registration number.");

export async function createPerson(
  ctx: RequestContext,
  body: CreatePersonBody,
): Promise<PublicPerson> {
  const input = {
    email: body.email,
    fullName: body.fullName,
    profile: body.profile,
    departmentId: body.departmentId ?? null,
    officeId: body.officeId ?? null,
    designationId: body.designationId ?? null,
    registrationNumber: body.registrationNumber ?? null,
  };
  const ruleErrors = validatePersonInput(input);
  if (ruleErrors.length > 0) throw validation(ruleErrors);

  return withTransaction(async (trx) => {
    const referenceErrors = await checkReferences(trx, input, null);
    if (referenceErrors.length > 0) throw validation(referenceErrors);

    if (await repo.findPersonByEmail(input.email, trx)) throw emailTaken();
    if (
      input.registrationNumber &&
      (await repo.findStudentByRegistration(input.registrationNumber, trx))
    ) {
      throw registrationTaken();
    }

    const id = uuid();
    try {
      await repo.insertPerson(trx, id, {
        email: input.email,
        full_name: input.fullName,
        profile: input.profile,
        department_id: input.departmentId,
        office_id: input.officeId,
        designation_id: input.designationId,
        registration_number: input.registrationNumber,
        mobile: body.mobile ?? null,
      });
    } catch (error) {
      return personDuplicate(error);
    }

    const person = toPerson((await repo.findPerson(id, trx))!);
    await audit.log(trx, {
      ...ctx,
      action: "directory.person_created",
      entityType: "directory_person",
      entityId: id,
      after: personAudit(person),
    });
    return person;
  });
}

export async function updatePerson(
  ctx: RequestContext,
  id: string,
  body: UpdatePersonBody,
): Promise<PublicPerson> {
  return withTransaction(async (trx) => {
    const row = await repo.findPerson(id, trx, true);
    if (!row) throw notFound("Person not found.");
    const before = toPerson(row);

    // The rules apply to the record as it will be, so a profile change must bring its own fields.
    const next = {
      email: row.email,
      fullName: body.fullName ?? row.full_name,
      profile: body.profile ?? row.profile,
      departmentId: body.departmentId !== undefined ? body.departmentId : row.department_id,
      officeId: body.officeId !== undefined ? body.officeId : row.office_id,
      designationId: body.designationId !== undefined ? body.designationId : row.designation_id,
      registrationNumber:
        body.registrationNumber !== undefined ? body.registrationNumber : row.registration_number,
    };
    const ruleErrors = validatePersonInput(next);
    if (ruleErrors.length > 0) throw validation(ruleErrors);

    const referenceErrors = await checkReferences(trx, next, {
      departmentId: row.department_id,
      officeId: row.office_id,
      designationId: row.designation_id,
    });
    if (referenceErrors.length > 0) throw validation(referenceErrors);

    if (
      next.registrationNumber &&
      next.registrationNumber !== row.registration_number &&
      (await repo.findStudentByRegistration(next.registrationNumber, trx))
    ) {
      throw registrationTaken();
    }

    try {
      await repo.updatePerson(trx, id, {
        full_name: next.fullName,
        profile: next.profile,
        department_id: next.departmentId,
        office_id: next.officeId,
        designation_id: next.designationId,
        registration_number: next.registrationNumber,
        ...(body.mobile !== undefined ? { mobile: body.mobile } : {}),
      });
    } catch (error) {
      return personDuplicate(error);
    }

    const person = toPerson((await repo.findPerson(id, trx))!);
    if (JSON.stringify(person) !== JSON.stringify(before)) {
      await audit.log(trx, {
        ...ctx,
        action: "directory.person_updated",
        entityType: "directory_person",
        entityId: id,
        before: personAudit(before),
        after: personAudit(person),
      });
    }
    return person;
  });
}

// --- ending, restoring and resetting access (D5) -----------------------------------------------

export interface PersonAccessReport {
  /** False when the call only reported what deactivating would do. */
  deactivated: boolean;
  person: PublicPerson;
  hasAccount: boolean;
  /** The authorities the person holds now; they end when the deactivation is confirmed. */
  authorities: {
    id: string;
    type: "DepartmentHead" | "OfficeHead";
    unit: { id: number; name: string };
  }[];
  /** Requisitions waiting at "Pending Recommendation" in those units. */
  waitingRequisitions: { total: number; sample: { id: string; department?: string }[] };
}

/**
 * Deactivates a person. Without `confirm` nothing changes: the answer lists the authorities that
 * would end and the requisitions waiting for them. With `confirm: true`, in one transaction: the
 * authorities end, the person goes inactive and the linked account is switched off with every
 * session ended at once.
 */
export async function deactivatePerson(
  ctx: RequestContext,
  id: string,
  body: DeactivatePersonBody,
): Promise<PersonAccessReport> {
  return withTransaction(async (trx) => {
    const row = await repo.findPerson(id, trx, true);
    if (!row) throw notFound("Person not found.");
    if (row.is_active !== 1) throw conflict("CONFLICT", "This person is already inactive.");

    const { authorities, waiting } = await reportAuthorities(trx, id);
    const account = await repo.findAccountOfPerson(trx, id, true);

    const report = (deactivated: boolean, person: PublicPerson): PersonAccessReport => ({
      deactivated,
      person,
      hasAccount: account !== undefined,
      authorities: authorities.map((a) => ({
        id: a.id,
        type: a.authority_type,
        unit: { id: a.unit_id, name: a.unit_name },
      })),
      waitingRequisitions: {
        total: waiting.total,
        sample: waiting.sample.map((r) => ({
          id: r.id,
          ...(r.department ? { department: r.department } : {}),
        })),
      },
    });

    const before = toPerson(row);
    if (!body.confirm) return report(false, before);

    await repo.endAuthorities(
      trx,
      authorities.map((a) => a.id),
      ctx.actor.id,
    );
    await repo.updatePerson(trx, id, { is_active: 0 });
    // The authorities are gone, so the derived Department Head role goes with them.
    await syncHeadRole(trx, id);
    if (account) {
      await revokeAccountAccess(
        trx,
        account.id,
        { isActive: false, reason: "person_deactivated" },
        ctx,
      );
    }

    const person = toPerson((await repo.findPerson(id, trx))!);
    await audit.log(trx, {
      ...ctx,
      action: "directory.person_deactivated",
      entityType: "directory_person",
      entityId: id,
      before: personAudit(before),
      after: {
        ...personAudit(person),
        authoritiesEnded: authorities.length,
        waitingRequisitions: waiting.total,
        accountSwitchedOff: account !== undefined,
      },
    });
    return report(true, person);
  });
}

/**
 * Reactivates a person. A linked account is switched on again but must prove its mailbox with a
 * new email code before it can be used (unless a Super Admin created it: then it is switched on
 * directly); its password and signature are kept. The authorities that
 * ended with the deactivation are not restored: the Super Admin assigns them again.
 */
export async function reactivatePerson(ctx: RequestContext, id: string): Promise<PublicPerson> {
  return withTransaction(async (trx) => {
    const row = await repo.findPerson(id, trx, true);
    if (!row) throw notFound("Person not found.");
    if (row.is_active === 1) throw conflict("CONFLICT", "This person is already active.");

    const before = toPerson(row);
    await repo.updatePerson(trx, id, { is_active: 1 });
    const account = await repo.findAccountOfPerson(trx, id, true);
    if (account) {
      await revokeAccountAccess(
        trx,
        account.id,
        {
          isActive: true,
          // An account a Super Admin created may have no working mailbox, so it needs no code.
          ...(account.created_by_admin === 1 ? {} : { state: "reverification_required" as const }),
          reason: "person_reactivated",
        },
        ctx,
      );
    }

    const person = toPerson((await repo.findPerson(id, trx))!);
    await audit.log(trx, {
      ...ctx,
      action: "directory.person_reactivated",
      entityType: "directory_person",
      entityId: id,
      before: personAudit(before),
      after: {
        ...personAudit(person),
        accountNeedsCode: account !== undefined && account.created_by_admin !== 1,
      },
    });
    return person;
  });
}

export interface ResetAccountResult {
  person: PublicPerson;
  /** True when a linked account existed and its credentials were cleared. */
  accountReset: boolean;
}

/**
 * For a mailbox that passes to a new holder: the directory record gets the new holder's name (and
 * designation, registration number, mobile), and a linked account loses its password, signature
 * and mobile and every session, and must be set up again from a new email code. The person's
 * authorities stay. Requisitions and approvals already stored keep what they recorded.
 */
export async function resetAccount(
  ctx: RequestContext,
  id: string,
  body: ResetAccountBody,
): Promise<ResetAccountResult> {
  return withTransaction(async (trx) => {
    const row = await repo.findPerson(id, trx, true);
    if (!row) throw notFound("Person not found.");
    if (row.is_active !== 1) {
      throw conflict("CONFLICT", "Reactivate this person before resetting the account.");
    }

    const before = toPerson(row);
    const next = {
      email: row.email,
      fullName: body.fullName,
      profile: row.profile,
      departmentId: row.department_id,
      officeId: row.office_id,
      designationId: body.designationId !== undefined ? body.designationId : row.designation_id,
      registrationNumber:
        row.profile === "Student" ? body.registrationNumber : row.registration_number,
    };
    const errors: ErrorDetail[] = [];
    if (row.profile === "Student" && !body.registrationNumber) {
      errors.push({
        path: "registrationNumber",
        message: "Enter the new holder's registration number.",
      });
    }
    errors.push(...validatePersonInput(next));
    if (errors.length > 0) throw validation(errors);

    const referenceErrors = await checkReferences(trx, next, {
      departmentId: row.department_id,
      officeId: row.office_id,
      designationId: row.designation_id,
    });
    if (referenceErrors.length > 0) throw validation(referenceErrors);
    if (
      next.registrationNumber &&
      next.registrationNumber !== row.registration_number &&
      (await repo.findStudentByRegistration(next.registrationNumber, trx))
    ) {
      throw registrationTaken();
    }

    try {
      await repo.updatePerson(trx, id, {
        full_name: next.fullName,
        designation_id: next.designationId,
        registration_number: next.registrationNumber ?? null,
        mobile: body.mobile ?? null,
      });
    } catch (error) {
      return personDuplicate(error);
    }

    const account = await repo.findAccountOfPerson(trx, id, true);
    if (account) {
      await revokeAccountAccess(
        trx,
        account.id,
        {
          state: "reset_pending",
          clearPassword: true,
          detachSignature: true,
          markUnverified: true,
          clearMobile: true,
          reason: "account_reset",
        },
        ctx,
      );
    }

    const person = toPerson((await repo.findPerson(id, trx))!);
    await audit.log(trx, {
      ...ctx,
      action: "directory.person_reset",
      entityType: "directory_person",
      entityId: id,
      before: personAudit(before),
      after: { ...personAudit(person), accountReset: account !== undefined },
    });
    return { person, accountReset: account !== undefined };
  });
}
