import { withTransaction, type Trx } from "../../db/transaction.js";
import { db } from "../../db/knex.js";
import { assertTransition } from "../../domain/requisitionStatus.js";
import { validation } from "../../errors/AppError.js";
import type { AuthUser } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import {
  activeAuthorityUnitIds,
  assertActiveAuthority,
  type AuthorityRef,
  resolveRoutingUnitId,
  whereRoutedTo,
} from "../../services/authority.js";
import { findTransportInCharge, notifyUser, notifyUsers } from "../../services/notify.js";
import type { RequisitionDto } from "./requisition.mapper.js";
import { toRequisitionDto } from "./requisition.mapper.js";
import { findRequisitionRow, type RequisitionRow } from "./requisition.repository.js";
import type { RecommendBody, RejectBody, SendBackBody } from "./requisition.schemas.js";
import {
  loadDto,
  loadParts,
  requisitionNotFound,
  viewerOf,
  type RequestContext,
} from "./requisition.service.js";

// Department Head use cases (Part 1 §11.2 transitions 4-6, §12.8). Every action locks the
// requisition, hides it (404) from a head without an active authority on its unit, checks the state (409),
// and writes the change, its audit row and its notifications in one transaction.

/** The name of the department or office a head acts for. */
const unitName = async (trx: Trx, unitId: number): Promise<string | null> =>
  (await trx("directory_units").where({ id: unitId }).first<{ name: string } | undefined>("name"))
    ?.name ?? null;

const headName = (user: AuthUser): string => user.record.fullName?.trim() || user.email;

// --- reading -------------------------------------------------------------------------------------

async function toDtos(rows: RequisitionRow[], user: AuthUser): Promise<{ data: RequisitionDto[] }> {
  const parts = await loadParts(rows, db);
  return { data: parts.map((part) => toRequisitionDto(part, viewerOf(user))) };
}

/**
 * Requisitions waiting for this head: routed to a unit the head holds an active authority on,
 * `Pending Recommendation`, not their own. A newly assigned head sees what already waits there.
 */
const inboxQuery = (user: AuthUser, unitIds: number[]) =>
  whereRoutedTo(
    db("requisitions as r")
      .where("r.status", "Pending Recommendation")
      .whereNot("r.requester_id", user.id),
    unitIds,
  );

/** `GET /recommender/inbox`, oldest first (the one waiting longest is on top). */
export async function inbox(user: AuthUser): Promise<{ data: RequisitionDto[] }> {
  const unitIds = await activeAuthorityUnitIds(db, user.id);
  if (unitIds.length === 0) return { data: [] };
  const rows = await inboxQuery(user, unitIds)
    .leftJoin("files as f", "f.id", "r.supporting_document_file_id")
    .select<RequisitionRow[]>("r.*", "f.original_name as document_name")
    .orderBy("r.created_at", "asc")
    .orderBy("r.id", "asc");
  return toDtos(rows, user);
}

export async function inboxCount(user: AuthUser): Promise<{ count: number }> {
  const unitIds = await activeAuthorityUnitIds(db, user.id);
  if (unitIds.length === 0) return { count: 0 };
  const row = await inboxQuery(user, unitIds)
    .count<{ count: number | string }[]>({ count: "*" })
    .first();
  return { count: Number(row?.count ?? 0) };
}

/** `GET /recommender/history`: "Recommended by me", most recently recommended first. */
export async function history(user: AuthUser): Promise<{ data: RequisitionDto[] }> {
  const rows = await db("requisitions as r")
    .leftJoin("files as f", "f.id", "r.supporting_document_file_id")
    .select<RequisitionRow[]>("r.*", "f.original_name as document_name")
    .where("r.recommender_id", user.id)
    .orderBy("r.recommended_at", "desc")
    .orderBy("r.id", "desc");
  return toDtos(rows, user);
}

// --- actions -------------------------------------------------------------------------------------

/**
 * The requisition, locked, for a head to act on. A draft, another department's requisition and the
 * head's own requisition are all 404, so their existence is not revealed.
 */
async function lockForHead(
  trx: Trx,
  user: AuthUser,
  id: string,
): Promise<{ row: RequisitionRow; authority: AuthorityRef }> {
  const row = await findRequisitionRow(id, trx, { forUpdate: true });
  if (!row || row.status === "Draft" || row.requester_id === user.id) throw requisitionNotFound();
  // Directory D6: the head needs an active authority on the unit the requisition is routed to.
  const authority = await assertActiveAuthority(trx, user, await resolveRoutingUnitId(trx, row));
  return { row, authority };
}

/** `POST /requisitions/:id/recommend`. */
export async function recommend(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  body: RecommendBody,
): Promise<RequisitionDto> {
  return withTransaction(async (trx) => {
    const { row, authority } = await lockForHead(trx, user, id);
    assertTransition("recommend", row.status);

    const name = headName(user);
    const message = body.message || null;
    await trx("requisitions")
      .where({ id })
      .update({
        status: "Recommended",
        recommender_id: user.id,
        recommender_name: name,
        recommender_message: message,
        // Directory D7: the head as the directory showed them now, and the authority they used, so a
        // later change of head, name or signature does not rewrite this recommendation.
        recommender_email: user.record.email,
        recommender_department: await unitName(trx, authority.unitId),
        recommender_designation: user.record.designation?.trim().slice(0, 150) || null,
        recommender_signature_file_id: user.record.signatureFileId,
        recommender_authority_id: authority.id,
        recommended_at: trx.raw("CURRENT_TIMESTAMP(3)"),
      });

    const link = { linkType: "requisition", linkId: id } as const;
    await notifyUsers(trx, await findTransportInCharge(trx), {
      type: "New Requisition",
      message:
        `${row.requester_name}'s requisition was recommended by ${name} and is awaiting Transport Office review.` +
        (message ? ` Message: "${message}"` : ""),
      ...link,
      dedupePrefix: `requisition.recommended:${id}`,
    });
    await notifyUser(trx, {
      recipientUserId: row.requester_id,
      type: "Recommendation",
      message: `Your requisition was recommended by ${name} and forwarded to the Transport Office.`,
      ...link,
      dedupeKey: `requisition.recommended:${id}:applicant`,
    });
    await audit.log(trx, {
      ...ctx,
      action: "requisition.recommended",
      entityType: "requisition",
      entityId: id,
      before: { status: row.status },
      after: { status: "Recommended", message },
    });
    return loadDto(id, viewerOf(user), trx);
  });
}

/**
 * `POST /requisitions/:id/reject`. Terminal. The reason and remarks are stored on every trip
 * (rejected with it), because the requisition itself has no rejection columns and the applicant's
 * screen reads them from the trips. Only the applicant is told.
 */
export async function reject(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  body: RejectBody,
): Promise<RequisitionDto> {
  return withTransaction(async (trx) => {
    const { row } = await lockForHead(trx, user, id);
    assertTransition("reject_by_head", row.status);

    const remarks = body.remarks || null;
    await trx("requisitions").where({ id }).update({ status: "Rejected" });
    await trx("trips")
      .where({ requisition_id: id })
      .update({ status: "Rejected", rejection_reason: body.reason, rejection_remarks: remarks });

    await notifyUser(trx, {
      recipientUserId: row.requester_id,
      type: "Recommendation",
      message: `Your requisition was rejected by ${headName(user)}: ${body.reason}${remarks ? ` — ${remarks}` : ""}.`,
      linkType: "requisition",
      linkId: id,
      dedupeKey: `requisition.rejected:${id}`,
    });
    await audit.log(trx, {
      ...ctx,
      action: "requisition.rejected",
      entityType: "requisition",
      entityId: id,
      before: { status: row.status },
      after: { status: "Rejected", reason: body.reason, remarks },
    });
    return loadDto(id, viewerOf(user), trx);
  });
}

/**
 * `POST /requisitions/:id/send-back-to-applicant`, the Department Head variant: a note is
 * required, the requisition must be `Pending Recommendation`, and the trips go back to `Pending`.
 * (The Transport In-Charge variant of the same endpoint is in `inCharge.service.ts`.)
 */
export async function sendBackByHead(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  body: SendBackBody,
): Promise<RequisitionDto> {
  const note = body.remarks || body.note;
  if (!note) {
    throw validation([{ path: "remarks", message: "Tell the applicant what to correct." }]);
  }
  return withTransaction(async (trx) => {
    const { row } = await lockForHead(trx, user, id);
    assertTransition("send_back_by_head", row.status);

    const name = headName(user);
    await trx("requisitions")
      .where({ id })
      .update({
        status: "Information Requested",
        send_back_note: note,
        sent_back_by: name,
        sent_back_at: trx.raw("CURRENT_TIMESTAMP(3)"),
      });
    await trx("trips")
      .where({ requisition_id: id })
      .update({ status: "Pending", rejection_reason: null, rejection_remarks: null });

    await notifyUser(trx, {
      recipientUserId: row.requester_id,
      type: "Sent Back to Applicant",
      message: `Your requisition was sent back by ${name}: ${note}`,
      linkType: "requisition",
      linkId: id,
    });
    await audit.log(trx, {
      ...ctx,
      action: "requisition.sent_back",
      entityType: "requisition",
      entityId: id,
      before: { status: row.status },
      after: { status: "Information Requested", sentBackBy: name, note },
    });
    return loadDto(id, viewerOf(user), trx);
  });
}
