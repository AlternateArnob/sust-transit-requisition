import { v4 as uuid } from "uuid";
import { withTransaction } from "../../db/transaction.js";
import { toIso } from "../../db/time.js";
import { conflict, forbidden, notFound } from "../../errors/AppError.js";
import { toPage, type Page } from "../../http/pagination.js";
import { audit, type AuditEntry } from "../../services/audit.js";
import { syncHeadRole } from "../../services/headRole.js";
import { findPerson, findUnit } from "./directory.admin.repository.js";
import * as repo from "./directory.authority.repository.js";
import type { AssignAuthorityBody, ListAuthoritiesQuery } from "./directory.schemas.js";

// Super Admin assigns and revokes approval authority (Requirements v3 §8, Directory D6). An
// authority is manual: a designation or a unit never grants one. Every write is one transaction
// with its audit row, and keeps the holder's derived `DepartmentHead` role in step.

type RequestContext = Pick<AuditEntry, "actor" | "ip" | "requestId"> & {
  actor: NonNullable<AuditEntry["actor"]>;
};

export interface PublicAuthority {
  id: string;
  type: "DepartmentHead" | "OfficeHead";
  person: { id: string; fullName: string; email: string };
  unit: { id: number; name: string; kind: "Department" | "Office" };
  isActive: boolean;
  createdAt: string;
  createdBy?: string;
  revokedAt?: string;
  revokedBy?: string;
}

const toAuthority = (row: repo.AuthorityRow): PublicAuthority => ({
  id: row.id,
  type: row.authority_type,
  person: { id: row.person_id, fullName: row.person_name, email: row.person_email },
  unit: { id: row.unit_id, name: row.unit_name, kind: row.unit_kind },
  isActive: row.is_active === 1,
  createdAt: toIso(row.created_at) ?? row.created_at,
  ...(row.created_by_email ? { createdBy: row.created_by_email } : {}),
  ...(row.revoked_at ? { revokedAt: toIso(row.revoked_at) ?? row.revoked_at } : {}),
  ...(row.revoked_by_email ? { revokedBy: row.revoked_by_email } : {}),
});

const authorityAudit = (authority: PublicAuthority) => ({
  personId: authority.person.id,
  unitId: authority.unit.id,
  unitName: authority.unit.name,
  type: authority.type,
  isActive: authority.isActive,
});

export async function listAuthorities(query: ListAuthoritiesQuery): Promise<Page<PublicAuthority>> {
  const { rows, total } = await repo.listAuthorities(query);
  return toPage(rows.map(toAuthority), query.page, query.pageSize, total);
}

/**
 * Gives a person an authority on a unit. Refused for an inactive person or unit, for the Super
 * Admin's own person (nobody assigns authority to themselves) and for an authority the person
 * already holds. A unit that is not the person's own department (for a department) or office (for
 * an office) answers `SCOPE_CONFIRMATION_REQUIRED` until `confirmScope` is sent.
 */
export async function assignAuthority(
  ctx: RequestContext,
  body: AssignAuthorityBody,
): Promise<PublicAuthority> {
  return withTransaction(async (trx) => {
    // Lock order: the person, then their account (in `syncHeadRole`), as in the deactivation.
    const person = await findPerson(body.personId, trx, true);
    if (!person) throw notFound("Person not found.");
    if (await isOwnPerson(trx, ctx.actor.id, person.id)) {
      throw forbidden("You can't assign authority to yourself.");
    }
    if (person.is_active !== 1) {
      throw conflict("CONFLICT", "This person is inactive. Reactivate the person first.");
    }

    const unit = await findUnit(body.unitId, trx, true);
    if (!unit) throw notFound("Department or office not found.");
    if (unit.is_active !== 1) {
      throw conflict("CONFLICT", `This ${unit.kind.toLowerCase()} is inactive.`);
    }
    if (await repo.findActiveAuthorityOf(trx, person.id, unit.id)) {
      throw conflict("CONFLICT", "This person already holds this authority.");
    }

    const ownUnitId = unit.kind === "Department" ? person.department_id : person.office_id;
    if (ownUnitId !== unit.id && !body.confirmScope) {
      throw conflict(
        "SCOPE_CONFIRMATION_REQUIRED",
        `${unit.name} is not this person's own ${unit.kind.toLowerCase()}. Confirm to assign it anyway.`,
        {
          person: {
            department: person.department_name ?? null,
            office: person.office_name ?? null,
          },
          unit: { id: unit.id, name: unit.name, kind: unit.kind },
        },
      );
    }

    const id = uuid();
    await repo.insertAuthority(trx, {
      id,
      person_id: person.id,
      authority_type: unit.kind === "Department" ? "DepartmentHead" : "OfficeHead",
      unit_id: unit.id,
      created_by: ctx.actor.id,
    });
    const roleChange = await syncHeadRole(trx, person.id);

    const authority = toAuthority((await repo.findAuthority(id, trx))!);
    await audit.log(trx, {
      ...ctx,
      action: "directory.authority_assigned",
      entityType: "approval_authority",
      entityId: id,
      after: {
        ...authorityAudit(authority),
        confirmedOutsideOwnUnit: ownUnitId !== unit.id,
        roleChange: roleChange ? { before: roleChange.before, after: roleChange.after } : null,
      },
    });
    return authority;
  });
}

/** Ends an authority. The row stays, with who ended it and when. */
export async function revokeAuthority(ctx: RequestContext, id: string): Promise<PublicAuthority> {
  return withTransaction(async (trx) => {
    // Lock order is the person, then the authority (as in the deactivation), so the two cannot
    // wait for each other.
    const peek = await repo.findAuthority(id, trx);
    if (!peek) throw notFound("Authority not found.");
    await findPerson(peek.person_id, trx, true);
    const row = await repo.findAuthority(id, trx, true);
    if (!row) throw notFound("Authority not found.");
    if (row.is_active !== 1) throw conflict("CONFLICT", "This authority has already ended.");

    const before = toAuthority(row);
    await repo.revokeAuthority(trx, id, ctx.actor.id);
    const roleChange = await syncHeadRole(trx, row.person_id);

    const authority = toAuthority((await repo.findAuthority(id, trx))!);
    await audit.log(trx, {
      ...ctx,
      action: "directory.authority_revoked",
      entityType: "approval_authority",
      entityId: id,
      before: authorityAudit(before),
      after: {
        ...authorityAudit(authority),
        roleChange: roleChange ? { before: roleChange.before, after: roleChange.after } : null,
      },
    });
    return authority;
  });
}

/** True when the acting account is the account of this very person. */
async function isOwnPerson(
  trx: Parameters<typeof repo.directoryPersonOfUser>[0],
  actorId: string,
  personId: string,
): Promise<boolean> {
  return (await repo.directoryPersonOfUser(trx, actorId)) === personId;
}
