import type { AuthUser } from "../../middleware/auth.js";
import { departmentScopeMatches } from "../../domain/recommendation.js";
import { isAdminRole } from "../../domain/permissions.js";
import { notFound } from "../../errors/AppError.js";
import {
  findFileById,
  findRequisitionByDocument,
  listSubmittedDepartmentsOf,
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
 *   scope, and the supporting document of such a requisition (`departmentScopeMatches`, §11.11);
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

  const isHead = user.role === "DepartmentHead";
  if (!isAdminRole(user.role) && !isHead) return false;

  const headScope = {
    headOfDepartment: user.record.headOfDepartment,
    headOfOffice: user.record.headOfOffice,
  };

  switch (file.purpose) {
    case "signature": {
      // Slips carry the requester's signature, so the Transport Office reads every one.
      if (isAdminRole(user.role)) return true;
      const departments = await listSubmittedDepartmentsOf(file.owner_user_id);
      return departments.some((department) => departmentScopeMatches(department, headScope));
    }
    case "supporting_document": {
      const requisition = await findRequisitionByDocument(file.id);
      if (!requisition || requisition.status === "Draft") return false;
      return isAdminRole(user.role) || departmentScopeMatches(requisition.department, headScope);
    }
    default:
      return false;
  }
}
