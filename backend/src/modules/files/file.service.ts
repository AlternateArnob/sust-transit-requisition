import type { AuthUser } from "../../middleware/auth.js";
import { db } from "../../db/knex.js";
import { isAdminRole } from "../../domain/permissions.js";
import { notFound } from "../../errors/AppError.js";
import {
  findActiveAuthority,
  resolveRoutingUnitId,
  type RoutingSubject,
} from "../../services/authority.js";
import {
  findFileById,
  findRequisitionByDocument,
  listRequisitionsKeepingSignature,
  listSubmittedRoutingOf,
  type FileRow,
} from "./file.repository.js";

/**
 * The file a user may download, or a 404 (Part 1 §12.17). A file that exists but may not be read
 * gets the same 404 as one that does not exist, so its existence is never revealed.
 *
 * Who may read what:
 *
 * - the owner: always, whatever the purpose;
 * - a Transport Office role (In-Charge, Administrator, Super Admin): every signature (to draw
 *   slips) and every supporting document of a submitted requisition;
 * - a Department Head: the signature of a user who has submitted a requisition in the head's
 *   scope (an active authority on the unit the requisition is routed to, Directory D6), and the
 *   supporting document of such a requisition;
 * - anyone who may see a submitted requisition: the signatures that requisition keeps as history,
 *   the requester's and the recommender's as they were when signed, even after the person has
 *   since replaced them (Directory D1; the requester sees the recommender's, for instance);
 * - everyone else: nothing.
 *
 * A draft is private to its owner (Appendix C rule 2), so a draft's supporting document is closed
 * to everyone but the owner, and a draft never makes its owner's signature readable to a head.
 */
export async function getReadableFile(fileId: string, user: AuthUser): Promise<FileRow> {
  const file = await findFileById(fileId);
  if (!file || !(await mayRead(file, user))) throw notFound("File not found");
  return file;
}

async function mayRead(file: FileRow, user: AuthUser): Promise<boolean> {
  if (file.owner_user_id === user.id) return true;
  if (file.purpose === "signature" && (await mayReadKeptSignature(file, user))) return true;

  const isHead = user.role === "DepartmentHead";
  if (!isAdminRole(user.role) && !isHead) return false;

  switch (file.purpose) {
    case "signature": {
      // Slips carry the requester's signature, so the Transport Office reads every one.
      if (isAdminRole(user.role)) return true;
      const routed = await listSubmittedRoutingOf(file.owner_user_id);
      for (const subject of routed) if (await headMayView(user, subject)) return true;
      return false;
    }
    case "supporting_document": {
      const requisition = await findRequisitionByDocument(file.id);
      if (!requisition || requisition.status === "Draft") return false;
      return isAdminRole(user.role) || (await headMayView(user, requisition));
    }
    default:
      return false;
  }
}

/** Whether `user` may see a submitted requisition routed like `subject` as a head. */
async function headMayView(user: AuthUser, subject: RoutingSubject): Promise<boolean> {
  if (user.role !== "DepartmentHead") return false;
  const unitId = await resolveRoutingUnitId(db, subject);
  return (await findActiveAuthority(db, user.id, unitId)) !== null;
}

/** A signature a submitted requisition keeps as history is readable by whoever may see that requisition. */
async function mayReadKeptSignature(file: FileRow, user: AuthUser): Promise<boolean> {
  const requisitions = await listRequisitionsKeepingSignature(file.id);
  for (const requisition of requisitions) {
    if (requisition.requester_id === user.id || (await headMayView(user, requisition))) {
      return true;
    }
  }
  return false;
}
