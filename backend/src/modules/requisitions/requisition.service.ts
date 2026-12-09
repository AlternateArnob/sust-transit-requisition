import { v4 as uuid } from "uuid";
import { APP_TIME_ZONE, MAX_NAME_LENGTH } from "../../config/constants.js";
import { env } from "../../config/env.js";
import { withTransaction, type DbExecutor, type Trx } from "../../db/transaction.js";
import { db } from "../../db/knex.js";
import { isAdminRole } from "../../domain/permissions.js";
import { missingProfileFields } from "../../domain/onboarding.js";
import { resolveSubmissionStatus, snapshotDepartment } from "../../domain/recommendation.js";
import { assertTransition } from "../../domain/requisitionStatus.js";
import { todayString } from "../../domain/schedule.js";
import {
  AppError,
  conflict,
  invalidState,
  notFound,
  unauthenticated,
  validation,
} from "../../errors/AppError.js";
import { audit, type AuditEntry } from "../../services/audit.js";
import {
  findActiveAuthority,
  resolveRoutingUnitId,
  unitsWithHead,
} from "../../services/authority.js";
import { detectFileType, sanitizeOriginalName } from "../../services/fileStorage.js";
import { getFileStore } from "../../services/fileStore.js";
import type { AuthUser } from "../../middleware/auth.js";
import { deleteFileRow, findFileById, insertFile } from "../files/file.repository.js";
import { findUserById, type UserRecord } from "../users/user.repository.js";
import {
  currentApplicationYear,
  ensureCounterRow,
  previewApplicationNumber,
  reserveApplicationNumber,
} from "./applicationNumber.js";
import { claimIdempotencyKey, completeIdempotencyKey, type StoredResponse } from "./idempotency.js";
import {
  notifyRequisitionResubmitted,
  notifyRequisitionSubmitted,
} from "./requisition.notifications.js";
import {
  toRequisitionDto,
  type RequisitionDto,
  type RequisitionParts,
  type Viewer,
} from "./requisition.mapper.js";
import {
  deleteRequisitionRow,
  findRequisitionRow,
  insertRequisition,
  insertTrips,
  listAllocationRows,
  listMileageRows,
  listRequisitionRowsByRequester,
  listTripRows,
  replaceTrips,
  updateAndStampResubmitted,
  updateRequisitionRow,
  type RequisitionRow,
} from "./requisition.repository.js";
import type {
  CreateRequisitionBody,
  ResubmitBody,
  SubmitDraftBody,
  UpdateDraftBody,
} from "./requisition.schemas.js";
import { prepareDraft, prepareSubmission, validateStoredDraft } from "./requisition.validation.js";

// Applicant-side use cases (Part 1 §11.2 transitions 1-3, §12.7). The requester is always the
// logged-in user, the status is always computed here, and every change runs in one transaction
// with its audit row and notifications. A requisition of someone else is a 404, never a 403, so
// its existence is not revealed (§9).

export type RequestContext = Pick<AuditEntry, "actor" | "ip" | "requestId"> & {
  actor: NonNullable<AuditEntry["actor"]>;
};

export const requisitionNotFound = () => notFound("Requisition not found.");

const today = (now: Date = new Date()): string => todayString(now, APP_TIME_ZONE);
export const viewerOf = (user: AuthUser): Viewer => ({ id: user.id, role: user.role });

// --- reading -------------------------------------------------------------------------------------

/**
 * Of the requisitions waiting for a recommendation, the ones whose unit has no active head
 * (Directory D7: they show as "Waiting for authority assignment" until a Super Admin assigns one).
 */
async function awaitingAuthorityIds(
  rows: RequisitionRow[],
  executor: DbExecutor,
): Promise<Set<string>> {
  const pending = rows.filter((row) => row.status === "Pending Recommendation");
  if (pending.length === 0) return new Set();
  const unitOf = new Map<string, number | null>();
  for (const row of pending) unitOf.set(row.id, await resolveRoutingUnitId(executor, row));
  const withHead = await unitsWithHead(executor, [
    ...new Set([...unitOf.values()].filter((id): id is number => id !== null)),
  ]);
  return new Set(
    pending
      .filter((row) => {
        const unit = unitOf.get(row.id);
        return unit === null || unit === undefined || !withHead.has(unit);
      })
      .map((row) => row.id),
  );
}

/** The rows a DTO needs for each requisition, loaded in four queries whatever the number of rows. */
export async function loadParts(
  rows: RequisitionRow[],
  executor: DbExecutor,
): Promise<RequisitionParts[]> {
  const ids = rows.map((row) => row.id);
  const [trips, allocations, mileage] = await Promise.all([
    listTripRows(ids, executor),
    listAllocationRows(ids, executor),
    listMileageRows(ids, executor),
  ]);
  const awaiting = await awaitingAuthorityIds(rows, executor);
  return rows.map((row) => ({
    row,
    awaitingAuthority: awaiting.has(row.id),
    trips: trips.filter((trip) => trip.requisition_id === row.id),
    allocations: allocations.filter((allocation) => allocation.requisition_id === row.id),
    mileage: mileage.filter((entry) => entry.requisition_id === row.id),
  }));
}

export async function loadDto(
  id: string,
  viewer: Viewer,
  executor: DbExecutor = db,
): Promise<RequisitionDto> {
  const row = await findRequisitionRow(id, executor);
  if (!row) throw new Error(`Requisition ${id} vanished`);
  const [parts] = await loadParts([row], executor);
  return toRequisitionDto(parts!, viewer);
}

export async function previewNextNumber(): Promise<{ applicationNumber: string }> {
  return { applicationNumber: await previewApplicationNumber() };
}

/** `GET /requisitions/mine`: the caller's own requisitions, newest first. */
export async function listMine(user: AuthUser): Promise<{ data: RequisitionDto[] }> {
  const rows = await listRequisitionRowsByRequester(user.id);
  const parts = await loadParts(rows, db);
  return { data: parts.map((part) => toRequisitionDto(part, viewerOf(user))) };
}

/**
 * `GET /requisitions/:id`. Allowed for the owner; for the Transport Office roles; and for a
 * Department Head with an active authority on the unit it is routed to. A draft is private to its
 * owner, so everyone else gets a 404 for it (Part 2, Appendix C rule 2).
 */
export async function getById(user: AuthUser, id: string): Promise<RequisitionDto> {
  const row = await findRequisitionRow(id);
  if (!row) throw requisitionNotFound();

  const isOwner = row.requester_id === user.id;
  const canSee =
    isOwner ||
    (row.status !== "Draft" &&
      (isAdminRole(user.role) ||
        (user.role === "DepartmentHead" &&
          (await findActiveAuthority(db, user.id, await resolveRoutingUnitId(db, row))) !== null)));
  if (!canSee) throw requisitionNotFound();

  const [parts] = await loadParts([row], db);
  return toRequisitionDto(parts!, viewerOf(user));
}

// --- shared helpers ------------------------------------------------------------------------------

/** 409 PROFILE_INCOMPLETE unless the requester's name, mobile, signature and affiliation are set. */
function assertProfileComplete(user: UserRecord): void {
  const missing = missingProfileFields({
    role: user.role,
    isVerified: user.isVerified,
    hasPassword: user.passwordHash !== null,
    hasSignature: user.signatureFileId !== null,
    applicantProfile: user.applicantProfile,
    fullName: user.fullName,
    mobile: user.mobile,
    department: user.department,
    office: user.office,
    designation: user.designation,
    studentRegNumber: user.studentRegNumber,
  });
  if (missing.length > 0) {
    throw conflict(
      "PROFILE_INCOMPLETE",
      "Complete your profile (including your signature) before submitting a requisition.",
      { missing },
    );
  }
}

/** The requester fields copied onto the requisition (so later profile edits do not change it). */
function snapshotRequester(
  requester: UserRecord,
  transportUser: { fullName?: string | null; mobile?: string | null } | undefined,
) {
  const clip = (value: string | null | undefined, max: number): string | null => {
    const trimmed = value?.trim();
    return trimmed ? trimmed.slice(0, max) : null;
  };
  return {
    requester_name:
      clip(requester.fullName, MAX_NAME_LENGTH) ??
      clip(transportUser?.fullName, MAX_NAME_LENGTH) ??
      requester.email,
    applicant_profile: requester.applicantProfile,
    department: snapshotDepartment(requester),
    contact_number: clip(requester.mobile, 30) ?? clip(transportUser?.mobile, 30),
  };
}

/**
 * What a submission records (Directory D7): the requester's snapshot, the unit the requisition is
 * routed to (the requester's department, or the office of an Officer) and whether the requester
 * holds an active authority on it, in which case they are their own recommender.
 */
async function submissionSnapshot(
  executor: DbExecutor,
  requester: UserRecord,
  transportUser: Parameters<typeof snapshotRequester>[1],
) {
  const base = snapshotRequester(requester, transportUser);
  const routingUnitId = await resolveRoutingUnitId(executor, {
    routing_unit_id: null,
    department: base.department,
    applicant_profile: base.applicant_profile,
  });
  const isHeadOfUnit = (await findActiveAuthority(executor, requester.id, routingUnitId)) !== null;
  return {
    isHeadOfUnit,
    snapshot: {
      ...base,
      routing_unit_id: routingUnitId,
      requester_email: requester.email,
      requester_designation: requester.designation?.trim().slice(0, 150) || null,
      requester_signature_file_id: requester.signatureFileId,
    },
  };
}

async function loadRequester(userId: string, executor: DbExecutor): Promise<UserRecord> {
  const requester = await findUserById(userId, executor);
  if (!requester || !requester.isActive) throw unauthenticated("Account no longer exists");
  return requester;
}

/** The caller's own requisition, locked; anything else is a 404. */
async function lockOwnRequisition(trx: Trx, user: AuthUser, id: string): Promise<RequisitionRow> {
  const row = await findRequisitionRow(id, trx, { forUpdate: true });
  if (!row || row.requester_id !== user.id) throw requisitionNotFound();
  return row;
}

const summary = (
  row: Pick<RequisitionRow, "status" | "requisition_type" | "purpose">,
  tripCount: number,
) => ({
  status: row.status,
  requisitionType: row.requisition_type,
  purpose: row.purpose,
  tripCount,
});

// --- create --------------------------------------------------------------------------------------

export interface CreateResult {
  status: number;
  body: unknown;
  /** True when the stored response of an earlier request with the same Idempotency-Key was sent. */
  replayed: boolean;
}

/**
 * `POST /requisitions`. `mode: "draft"` stores whatever is complete; `mode: "submit"` validates
 * everything, numbers the requisition, picks its first status (§11.3) and notifies the next actor.
 * With an `Idempotency-Key`, a retry gets the first response back instead of a second requisition.
 */
export async function create(
  ctx: RequestContext,
  user: AuthUser,
  body: CreateRequisitionBody,
  idempotency?: { key: string; hash: string },
): Promise<CreateResult> {
  const now = new Date();
  const year = currentApplicationYear(now);
  await ensureCounterRow(year);

  return withTransaction(async (trx): Promise<CreateResult> => {
    if (idempotency) {
      const stored: StoredResponse | null = await claimIdempotencyKey(
        trx,
        user.id,
        idempotency.key,
        idempotency.hash,
      );
      if (stored) return { ...stored, replayed: true };
    }

    const requester = await loadRequester(user.id, trx);
    const submitting = body.mode === "submit";
    if (submitting) assertProfileComplete(requester);
    const prepared = submitting ? prepareSubmission(body, today(now)) : prepareDraft(body);

    const submission = submitting
      ? await submissionSnapshot(trx, requester, body.transportUser)
      : null;
    const status = submission
      ? resolveSubmissionStatus({
          profile: requester.applicantProfile,
          requisitionType: body.requisitionType,
          isHeadOfUnit: submission.isHeadOfUnit,
        })
      : ("Draft" as const);
    const snapshot = submission?.snapshot ?? snapshotRequester(requester, body.transportUser);
    const firstDate = prepared.trips[0]?.date ?? null;

    const id = await reserveApplicationNumber(trx, year);
    await insertRequisition(trx, {
      id,
      requester_id: requester.id,
      ...snapshot,
      requisition_type: body.requisitionType,
      purpose: prepared.purpose,
      start_date: firstDate,
      end_date: firstDate,
      status,
    });
    await insertTrips(trx, id, prepared.trips);

    await audit.log(trx, {
      ...ctx,
      action: "requisition.created",
      entityType: "requisition",
      entityId: id,
      after: {
        ...summary(
          { status, requisition_type: body.requisitionType, purpose: prepared.purpose },
          prepared.trips.length,
        ),
        mode: body.mode,
      },
    });
    if (submitting) {
      await audit.log(trx, {
        ...ctx,
        action: "requisition.submitted",
        entityType: "requisition",
        entityId: id,
        before: { status: "Draft" },
        after: { status },
      });
      await notifyRequisitionSubmitted(trx, {
        id,
        requesterId: requester.id,
        requesterName: snapshot.requester_name,
        requisitionType: body.requisitionType,
        department: snapshot.department,
        applicantProfile: snapshot.applicant_profile,
        routingUnitId: submission?.snapshot.routing_unit_id ?? null,
        tripCount: prepared.trips.length,
        needsRecommendation: status === "Pending Recommendation",
      });
    }

    const dto = await loadDto(id, viewerOf(user), trx);
    const response = { status: 201, body: dto };
    if (idempotency) await completeIdempotencyKey(trx, user.id, idempotency.key, response);
    return { ...response, replayed: false };
  });
}

// --- edit / submit / delete a draft ----------------------------------------------------------------

/** `PUT /requisitions/:id`: replaces the fields and trips of the caller's own draft. */
export async function updateDraft(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  body: UpdateDraftBody,
): Promise<RequisitionDto> {
  return withTransaction(async (trx) => {
    const row = await lockOwnRequisition(trx, user, id);
    assertTransition("edit_draft", row.status);

    const requester = await loadRequester(user.id, trx);
    const prepared = prepareDraft(body);
    const snapshot = snapshotRequester(requester, body.transportUser);
    const firstDate = prepared.trips[0]?.date ?? null;

    await updateRequisitionRow(trx, id, {
      ...snapshot,
      requisition_type: body.requisitionType,
      purpose: prepared.purpose,
      start_date: firstDate,
      end_date: firstDate,
    });
    await replaceTrips(trx, id, prepared.trips);
    await audit.log(trx, {
      ...ctx,
      action: "requisition.updated",
      entityType: "requisition",
      entityId: id,
      before: { requisitionType: row.requisition_type, purpose: row.purpose },
      after: {
        requisitionType: body.requisitionType,
        purpose: prepared.purpose,
        tripCount: prepared.trips.length,
      },
    });
    return loadDto(id, viewerOf(user), trx);
  });
}

/**
 * `POST /requisitions/:id/submit`: submits a stored draft with the same validation as a direct
 * submission. The declaration is not stored, so the request carries it.
 */
export async function submitDraft(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  body: SubmitDraftBody,
): Promise<RequisitionDto> {
  const now = new Date();
  return withTransaction(async (trx) => {
    const row = await lockOwnRequisition(trx, user, id);
    assertTransition("submit", row.status);

    const requester = await loadRequester(user.id, trx);
    assertProfileComplete(requester);

    const tripRows = await listTripRows([id], trx);
    validateStoredDraft(
      {
        requisitionType: row.requisition_type,
        purpose: row.purpose,
        declarationConfirmed: body.declarationConfirmed,
        trips: tripRows.map((trip) => ({
          date: trip.trip_date,
          startTime: trip.start_time.slice(0, 5),
          endTime: trip.end_time.slice(0, 5),
          stoppageSequence:
            typeof trip.stoppage_sequence === "string"
              ? (JSON.parse(trip.stoppage_sequence) as string[])
              : trip.stoppage_sequence,
        })),
      },
      today(now),
    );

    // Refresh the snapshot: the profile may have changed since the draft was saved.
    const { snapshot, isHeadOfUnit } = await submissionSnapshot(trx, requester, {
      mobile: row.contact_number,
    });
    const status = resolveSubmissionStatus({
      profile: requester.applicantProfile,
      requisitionType: row.requisition_type,
      isHeadOfUnit,
    });
    await updateRequisitionRow(trx, id, { ...snapshot, status });

    await audit.log(trx, {
      ...ctx,
      action: "requisition.submitted",
      entityType: "requisition",
      entityId: id,
      before: { status: row.status },
      after: { status },
    });
    await notifyRequisitionSubmitted(trx, {
      id,
      requesterId: requester.id,
      requesterName: snapshot.requester_name,
      requisitionType: row.requisition_type,
      department: snapshot.department,
      applicantProfile: snapshot.applicant_profile,
      routingUnitId: snapshot.routing_unit_id,
      tripCount: tripRows.length,
      needsRecommendation: status === "Pending Recommendation",
    });
    return loadDto(id, viewerOf(user), trx);
  });
}

/**
 * `PUT /requisitions/:id/resubmit` (Part 1 §11.4): the owner corrects a requisition that was sent
 * back and sends it again. Same validation as a submission. A requisition a head already
 * recommended goes straight to the Transport Office; otherwise the normal rule (§11.3) applies.
 * The number and `created_at` stay; the send-back note and the Administrator's remarks are cleared.
 */
export async function resubmit(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  body: ResubmitBody,
): Promise<RequisitionDto> {
  const now = new Date();
  return withTransaction(async (trx) => {
    const row = await lockOwnRequisition(trx, user, id);
    assertTransition("resubmit", row.status);

    const requester = await loadRequester(user.id, trx);
    assertProfileComplete(requester);
    const prepared = prepareSubmission({ ...body, mode: "submit" }, today(now));

    const { snapshot, isHeadOfUnit } = await submissionSnapshot(trx, requester, body.transportUser);
    const status = resolveSubmissionStatus({
      profile: requester.applicantProfile,
      requisitionType: body.requisitionType,
      isHeadOfUnit,
      hasRecommender: row.recommender_id !== null,
    });
    const firstDate = prepared.trips[0]?.date ?? null;

    await updateAndStampResubmitted(trx, id, {
      ...snapshot,
      requisition_type: body.requisitionType,
      purpose: prepared.purpose,
      start_date: firstDate,
      end_date: firstDate,
      status,
      send_back_note: null,
      sent_back_by: null,
      sent_back_at: null,
      transport_office_remarks: null,
    });
    await replaceTrips(trx, id, prepared.trips);

    await audit.log(trx, {
      ...ctx,
      action: "requisition.resubmitted",
      entityType: "requisition",
      entityId: id,
      before: {
        status: row.status,
        sendBackNote: row.send_back_note,
        sentBackBy: row.sent_back_by,
      },
      after: { status, tripCount: prepared.trips.length },
    });
    await notifyRequisitionResubmitted(trx, {
      id,
      requesterId: requester.id,
      requesterName: snapshot.requester_name,
      requisitionType: body.requisitionType,
      department: snapshot.department,
      applicantProfile: snapshot.applicant_profile,
      routingUnitId: snapshot.routing_unit_id,
      tripCount: prepared.trips.length,
      needsRecommendation: status === "Pending Recommendation",
    });
    return loadDto(id, viewerOf(user), trx);
  });
}

/** `DELETE /requisitions/:id`: only the owner's own draft; its document goes with it. */
export async function deleteDraft(ctx: RequestContext, user: AuthUser, id: string): Promise<void> {
  let storageName: string | undefined;
  await withTransaction(async (trx) => {
    const row = await lockOwnRequisition(trx, user, id);
    if (row.status !== "Draft") throw invalidState("Only a draft can be deleted.");

    const tripCount = (await listTripRows([id], trx)).length;
    await deleteRequisitionRow(trx, id);
    if (row.supporting_document_file_id) {
      const file = await findFileById(row.supporting_document_file_id, trx);
      if (file) {
        storageName = file.storage_name;
        await deleteFileRow(file.id, trx);
      }
    }
    await audit.log(trx, {
      ...ctx,
      action: "requisition.deleted",
      entityType: "requisition",
      entityId: id,
      before: summary(row, tripCount),
    });
  });
  if (storageName) await getFileStore().discard(storageName);
}

// --- supporting document -------------------------------------------------------------------------

export interface DocumentUpload {
  buffer: Buffer;
  originalName?: string;
}

/**
 * `POST /requisitions/:id/supporting-document`: stores (or replaces) the one optional document
 * while the requisition is a Draft or sent back (`Information Requested`). PDF, PNG or JPEG,
 * decided by the file's first bytes. The previous file is removed from disk after the commit; the
 * new one is removed again if the transaction fails.
 */
export async function uploadSupportingDocument(
  ctx: RequestContext,
  user: AuthUser,
  id: string,
  upload: DocumentUpload,
): Promise<RequisitionDto> {
  if (upload.buffer.length > env.MAX_DOCUMENT_BYTES) {
    throw new AppError(413, "PAYLOAD_TOO_LARGE", "The document is too large.", {
      maxBytes: env.MAX_DOCUMENT_BYTES,
    });
  }
  const detected = detectFileType(upload.buffer);
  if (!detected) {
    throw validation([{ path: "file", message: "The document must be a PDF, PNG or JPEG file." }]);
  }

  const store = getFileStore();
  const written = await store.stage(upload.buffer, detected);
  const fileId = uuid();
  const replaced: { storageName?: string } = {};

  try {
    const dto = await withTransaction(async (trx) => {
      const row = await lockOwnRequisition(trx, user, id);
      if (row.status !== "Draft" && row.status !== "Information Requested") {
        throw invalidState(
          "A document can only be added while the requisition is a draft or has been sent back.",
        );
      }

      await insertFile(
        {
          id: fileId,
          owner_user_id: user.id,
          purpose: "supporting_document",
          original_name: sanitizeOriginalName(upload.originalName, `document.${detected.ext}`),
          mime_type: detected.mime,
          size_bytes: written.sizeBytes,
          storage_name: written.storageName,
          sha256: written.sha256,
        },
        trx,
      );
      await store.persist(trx, fileId, written);
      // Point at the new file first, then delete the old row (ON DELETE SET NULL would clear it).
      await updateRequisitionRow(trx, id, { supporting_document_file_id: fileId });
      if (row.supporting_document_file_id) {
        const old = await findFileById(row.supporting_document_file_id, trx);
        if (old) {
          replaced.storageName = old.storage_name;
          await deleteFileRow(old.id, trx);
        }
      }
      await audit.log(trx, {
        ...ctx,
        action: "requisition.document_uploaded",
        entityType: "requisition",
        entityId: id,
        after: { fileId, mimeType: detected.mime, sizeBytes: written.sizeBytes },
      });
      return loadDto(id, viewerOf(user), trx);
    });
    if (replaced.storageName) await store.discard(replaced.storageName);
    return dto;
  } catch (error) {
    await store.discard(written.storageName);
    throw error;
  }
}
