import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./audit.controller.js";
import { listAuditLogsQuery } from "./audit.schemas.js";

/** Audit trail, mounted at `/audit-logs`. Super Admin only and read-only (Part 1 §19.2). */
export const auditLogsRouter = Router();

auditLogsRouter.use(authenticate(), requireRole("SuperAdmin"));

auditLogsRouter.get("/", validate({ query: listAuditLogsQuery }), controller.list);
