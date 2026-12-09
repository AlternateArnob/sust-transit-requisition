import { v4 as uuid } from "uuid";
import { DIRECTORY_IMPORT_TTL_MINUTES } from "../../config/constants.js";
import { db } from "../../db/knex.js";
import { fromDbDateTime } from "../../db/time.js";
import { withTransaction } from "../../db/transaction.js";
import {
  diffImport,
  matchKey,
  matchUnit,
  parseImportProfile,
  touchesAuthority,
  type FieldChange,
  type ImportDisplay,
  type MatchableUnit,
} from "../../domain/directoryImport.js";
import { normaliseEmail, validatePersonInput } from "../../domain/directoryRules.js";
import { AppError, conflict, notFound } from "../../errors/AppError.js";
import { PHONE_PATTERN } from "../../http/fields.js";
import { audit, type AuditEntry } from "../../services/audit.js";
import type { PersonColumns } from "./directory.admin.repository.js";
import * as admin from "./directory.admin.repository.js";
import type { ImportRow } from "./directory.import.parse.js";
import { parseImportFile } from "./directory.import.parse.js";
import * as repo from "./directory.import.repository.js";

// CSV import with preview (Requirements v3 §2.1, §2.2). A preview checks every row and stores the
// rows in `directory_import_batches`; a confirm checks them again against the database as it is
// then, and applies the valid ones in one transaction. Nothing is created from a name that matches
// nothing, and the import never touches an account's mobile number.

type RequestContext = Pick<AuditEntry, "actor" | "ip" | "requestId"> & {
  actor: NonNullable<AuditEntry["actor"]>;
};

export interface RowIssue {
  code: string;
  message: string;
}

export type RowStatus = "add" | "update" | "unchanged" | "rejected";

export interface PreviewRow {
  line: number;
  email: string;
  fullName: string;
  status: RowStatus;
  /** The record as it will be (add, unchanged). */
  person?: ImportDisplay;
  /** Old and new value of each changed field (update). */
  changes?: FieldChange[];
  warnings?: string[];
  error?: RowIssue;
}

export interface ImportPreview {
  batchId: string;
  expiresAt: string;
  counts: { total: number; add: number; update: number; unchanged: number; rejected: number };
  add: PreviewRow[];
  update: PreviewRow[];
  unchanged: PreviewRow[];
  rejected: PreviewRow[];
}

export interface ImportResult {
  batchId: string;
  appliedAt: string;
  counts: { added: number; updated: number; unchanged: number; rejected: number };
  rejected: Array<{ line: number; email: string; error: RowIssue }>;
}

interface Planned {
  kind: "add" | "update";
  id: string | null;
  columns: PersonColumns;
}

interface UnitOption extends MatchableUnit {
  isActive: boolean;
}

const RULE_CODES: Record<string, string> = {
  email: "EMAIL_NOT_ALLOWED",
  fullName: "FULL_NAME_REQUIRED",
  departmentId: "DEPARTMENT_RULE",
  officeId: "OFFICE_RULE",
  designationId: "DESIGNATION_RULE",
  registrationNumber: "REGISTRATION_RULE",
};

const label = (kind: "department" | "office" | "designation") => kind;

/**
 * Checks every row with the rules of manual entry plus name matching and duplicates, and says what
 * each valid row would do. `lock` locks the units, designations and people it reads (a confirm).
 */
async function analyse(
  executor: Parameters<typeof repo.listUnits>[0],
  rows: readonly ImportRow[],
  lock: boolean,
): Promise<{ rows: PreviewRow[]; planned: Map<number, Planned> }> {
  const unitRows = await repo.listUnits(executor, lock);
  const designationRows = await repo.listDesignations(executor, lock);
  const option = (row: repo.MatchUnitRow): UnitOption => ({
    id: row.id,
    name: row.name,
    shortCode: row.short_code,
    isActive: row.is_active === 1,
  });
  const departments = unitRows.filter((row) => row.kind === "Department").map(option);
  const offices = unitRows.filter((row) => row.kind === "Office").map(option);
  const designations: UnitOption[] = designationRows.map((row) => ({
    id: row.id,
    name: row.name,
    shortCode: null,
    isActive: row.is_active === 1,
  }));
  const unitName = new Map(unitRows.map((row) => [row.id, row.name]));
  const designationName = new Map(designationRows.map((row) => [row.id, row.name]));

  const emails = [...new Set(rows.map((row) => normaliseEmail(row.email)).filter(Boolean))];
  const existingRows = await repo.findPeopleByEmails(executor, emails, lock);
  const existingByEmail = new Map(existingRows.map((row) => [row.email, row]));
  const registrations = [
    ...new Set(rows.map((row) => row.registrationNumber.trim()).filter(Boolean)),
  ];
  const owners = new Map(
    (await repo.findRegistrationOwners(executor, registrations)).map((row) => [
      matchKey(row.registration_number),
      row.id,
    ]),
  );
  const holders = await repo.peopleWithActiveAuthority(
    executor,
    existingRows.map((row) => row.id),
  );

  const seenEmail = new Map<string, number>();
  const seenRegistration = new Map<string, number>();
  const outcomes: PreviewRow[] = [];
  const planned = new Map<number, Planned>();

  for (const [index, row] of rows.entries()) {
    const issues: RowIssue[] = [];
    const issue = (code: string, message: string) => issues.push({ code, message });
    const email = normaliseEmail(row.email);
    const fullName = row.fullName.trim();
    const existing = existingByEmail.get(email);
    const base = { line: row.line, email, fullName };

    const firstEmailLine = seenEmail.get(email);
    if (email !== "" && firstEmailLine !== undefined) {
      issue("DUPLICATE_EMAIL_IN_FILE", `The same email is already on line ${firstEmailLine}.`);
    }
    if (email !== "" && firstEmailLine === undefined) seenEmail.set(email, row.line);

    const profile = parseImportProfile(row.profile);
    if (!profile) issue("INVALID_PROFILE", "Profile must be Student, Teacher or Staff/Officer.");

    const resolve = (
      value: string,
      list: readonly UnitOption[],
      kind: "department" | "office" | "designation",
      current: number | null | undefined,
    ): number | null => {
      if (value.trim() === "") return null;
      const found = matchUnit(value, list);
      if (!found) {
        issue(`UNKNOWN_${kind.toUpperCase()}`, `Unknown ${label(kind)}: "${value.trim()}".`);
        return null;
      }
      if (!found.isActive && current !== found.id) {
        issue(
          `INACTIVE_${kind.toUpperCase()}`,
          `The ${label(kind)} "${found.name}" is not active.`,
        );
      }
      return found.id;
    };
    const departmentId = resolve(
      row.department,
      departments,
      "department",
      existing?.department_id,
    );
    const officeId = resolve(row.office, offices, "office", existing?.office_id);
    const designationId = resolve(
      row.designation,
      designations,
      "designation",
      existing?.designation_id,
    );

    const registrationNumber = row.registrationNumber.trim() || null;
    if (registrationNumber) {
      const key = matchKey(registrationNumber);
      const firstLine = seenRegistration.get(key);
      if (firstLine !== undefined) {
        issue(
          "DUPLICATE_REGISTRATION_IN_FILE",
          `The same registration number is already on line ${firstLine}.`,
        );
      } else {
        seenRegistration.set(key, row.line);
      }
      const owner = owners.get(key);
      if (owner !== undefined && owner !== existing?.id) {
        issue("REGISTRATION_NUMBER_TAKEN", "Another student already has this registration number.");
      }
    }

    const mobile = row.mobile.trim() || null;
    if (mobile !== null && !PHONE_PATTERN.test(mobile)) {
      issue("INVALID_MOBILE", "Enter a valid mobile number.");
    }

    if (profile) {
      for (const error of validatePersonInput({
        email,
        fullName,
        profile,
        departmentId,
        officeId,
        designationId,
        registrationNumber,
      })) {
        issue(RULE_CODES[error.path] ?? "INVALID_ROW", error.message);
      }
    }

    if (issues.length > 0 || !profile) {
      outcomes.push({
        ...base,
        status: "rejected",
        error: {
          code: issues[0]!.code,
          message: issues.map((entry) => entry.message).join(" "),
        },
      });
      continue;
    }

    const next: ImportDisplay = {
      fullName,
      profile,
      department: departmentId === null ? null : (unitName.get(departmentId) ?? null),
      office: officeId === null ? null : (unitName.get(officeId) ?? null),
      designation: designationId === null ? null : (designationName.get(designationId) ?? null),
      registrationNumber,
      mobile,
    };
    const columns: PersonColumns = {
      email,
      full_name: fullName,
      profile,
      department_id: departmentId,
      office_id: officeId,
      designation_id: designationId,
      registration_number: registrationNumber,
      mobile: mobile ?? existing?.mobile ?? null,
    };

    if (!existing) {
      outcomes.push({ ...base, status: "add", person: next });
      planned.set(index, { kind: "add", id: null, columns });
      continue;
    }

    const current: ImportDisplay = {
      fullName: existing.full_name,
      profile: existing.profile,
      department:
        existing.department_id === null ? null : (unitName.get(existing.department_id) ?? null),
      office: existing.office_id === null ? null : (unitName.get(existing.office_id) ?? null),
      designation:
        existing.designation_id === null
          ? null
          : (designationName.get(existing.designation_id) ?? null),
      registrationNumber: existing.registration_number,
      mobile: existing.mobile,
    };
    const changes = diffImport(current, next);
    if (changes.length === 0) {
      outcomes.push({ ...base, status: "unchanged", person: next });
      continue;
    }
    const warnings =
      holders.has(existing.id) && touchesAuthority(changes)
        ? [
            "This person holds an approval authority. Changing the profile, department or office may leave it without a base.",
          ]
        : [];
    outcomes.push({
      ...base,
      status: "update",
      changes,
      ...(warnings.length > 0 ? { warnings } : {}),
    });
    planned.set(index, { kind: "update", id: existing.id, columns });
  }
  return { rows: outcomes, planned };
}

const countOf = (rows: readonly PreviewRow[], status: RowStatus) =>
  rows.filter((row) => row.status === status).length;

export async function preview(
  ctx: RequestContext,
  file: { buffer: Buffer; mimetype: string } | undefined,
): Promise<ImportPreview> {
  const rows = parseImportFile(file);
  const analysis = await analyse(db, rows, false);

  const batchId = uuid();
  const expiresAt = new Date(Date.now() + DIRECTORY_IMPORT_TTL_MINUTES * 60_000);
  await repo.insertBatch(db, {
    id: batchId,
    createdBy: ctx.actor.id,
    payload: { rows },
    expiresAt,
  });

  const byStatus = (status: RowStatus) => analysis.rows.filter((row) => row.status === status);
  return {
    batchId,
    expiresAt: expiresAt.toISOString(),
    counts: {
      total: analysis.rows.length,
      add: countOf(analysis.rows, "add"),
      update: countOf(analysis.rows, "update"),
      unchanged: countOf(analysis.rows, "unchanged"),
      rejected: countOf(analysis.rows, "rejected"),
    },
    add: byStatus("add"),
    update: byStatus("update"),
    unchanged: byStatus("unchanged"),
    rejected: byStatus("rejected"),
  };
}

export async function confirm(ctx: RequestContext, batchId: string): Promise<ImportResult> {
  return withTransaction(async (trx) => {
    const batch = await repo.findBatch(trx, batchId, true);
    if (!batch) throw notFound("Import not found.");
    // A second confirm gets the stored result and changes nothing.
    if (batch.status === "applied" && batch.result) return batch.result as ImportResult;
    const expiresAt = fromDbDateTime(batch.expires_at);
    if (batch.status === "expired" || !expiresAt || expiresAt.getTime() <= Date.now()) {
      throw new AppError(410, "IMPORT_EXPIRED", "This preview has expired. Upload the file again.");
    }
    const rows = (batch.payload as { rows?: ImportRow[] } | null)?.rows;
    if (!rows) throw conflict("CONFLICT", "This import cannot be applied.");

    // The rows are checked again against the directory as it is now.
    const analysis = await analyse(trx, rows, true);
    for (const plan of analysis.planned.values()) {
      if (plan.kind === "add") await admin.insertPerson(trx, uuid(), plan.columns);
      else {
        const changed: Partial<PersonColumns> = { ...plan.columns };
        delete changed.email; // the email is the key; an update never changes it
        await admin.updatePerson(trx, plan.id!, changed);
      }
    }

    const result: ImportResult = {
      batchId,
      appliedAt: new Date().toISOString(),
      counts: {
        added: countOf(analysis.rows, "add"),
        updated: countOf(analysis.rows, "update"),
        unchanged: countOf(analysis.rows, "unchanged"),
        rejected: countOf(analysis.rows, "rejected"),
      },
      rejected: analysis.rows
        .filter((row) => row.status === "rejected")
        .map((row) => ({ line: row.line, email: row.email, error: row.error! })),
    };
    await audit.log(trx, {
      ...ctx,
      action: "directory.import_applied",
      entityType: "directory_import",
      entityId: batchId,
      after: { counts: result.counts },
    });
    await repo.markBatchApplied(trx, batchId, result);
    return result;
  });
}
