import type { ApplicantProfile, FilePurpose } from "../../config/constants.js";
import { db } from "../../db/knex.js";
import type { DbExecutor } from "../../db/transaction.js";
import type { RoutingSubject } from "../../services/authority.js";

/** A row of the `files` table (Part 1 §10.2). */
export interface FileRow {
  id: string;
  owner_user_id: string;
  purpose: FilePurpose;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  storage_name: string;
  sha256: string;
  created_at: string;
}

export type NewFile = Omit<FileRow, "created_at">;

export async function insertFile(file: NewFile, executor: DbExecutor = db): Promise<void> {
  await executor("files").insert(file);
}

export async function findFileById(id: string, executor: DbExecutor = db): Promise<FileRow | null> {
  const row = await executor<FileRow>("files").where({ id }).first();
  return row ?? null;
}

export async function deleteFileRow(id: string, executor: DbExecutor = db): Promise<void> {
  await executor("files").where({ id }).delete();
}

/** The part of a requisition that decides who may read its supporting document. */
export interface DocumentRequisitionRef {
  status: string;
  department: string | null;
  routing_unit_id: number | null;
  applicant_profile: ApplicantProfile | null;
}

/**
 * The requisition a supporting document is attached to, or `null` when no requisition uses it
 * (a replaced or never-attached file). The owner check happens in the service.
 */
export async function findRequisitionByDocument(
  fileId: string,
  executor: DbExecutor = db,
): Promise<DocumentRequisitionRef | null> {
  const row = await executor("requisitions")
    .where({ supporting_document_file_id: fileId })
    .first<DocumentRequisitionRef | undefined>(
      "status",
      "department",
      "routing_unit_id",
      "applicant_profile",
    );
  return row ?? null;
}

/** What decides who may read a signature that a submitted requisition keeps as history. */
export interface SnapshotRequisitionRef {
  requester_id: string;
  status: string;
  department: string | null;
  routing_unit_id: number | null;
  applicant_profile: ApplicantProfile | null;
}

/**
 * The submitted requisitions that keep `fileId` as their requester or recommender signature
 * (Directory D1). A draft keeps nothing: a signature is snapshotted when it is submitted.
 */
export async function listRequisitionsKeepingSignature(
  fileId: string,
  executor: DbExecutor = db,
): Promise<SnapshotRequisitionRef[]> {
  return executor("requisitions")
    .where((match) =>
      match
        .where({ requester_signature_file_id: fileId })
        .orWhere({ recommender_signature_file_id: fileId }),
    )
    .whereNot({ status: "Draft" })
    .select<SnapshotRequisitionRef[]>(
      "requester_id",
      "status",
      "department",
      "routing_unit_id",
      "applicant_profile",
    );
}

/**
 * Where every requisition `userId` has submitted is routed. Drafts are left out on purpose:
 * a draft is private to its owner (Part 2, Appendix C rule 2), so it can never make someone else
 * eligible to see the owner's files.
 */
export async function listSubmittedRoutingOf(
  userId: string,
  executor: DbExecutor = db,
): Promise<RoutingSubject[]> {
  return executor("requisitions")
    .where({ requester_id: userId })
    .whereNot({ status: "Draft" })
    .distinct("routing_unit_id", "department", "applicant_profile")
    .select<RoutingSubject[]>();
}
