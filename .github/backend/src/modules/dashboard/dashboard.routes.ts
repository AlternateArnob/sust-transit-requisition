import { Router } from "express";
import { isAdminRole } from "../../domain/permissions.js";
import { authenticate, requireCapability, requireRole } from "../../middleware/auth.js";
import * as controller from "./dashboard.controller.js";

/** `/dashboard/*` (Part 1 §12.16). */
export const dashboardRouter = Router();
dashboardRouter.use(authenticate());

dashboardRouter.get("/operations", requireCapability(isAdminRole), controller.operations);
dashboardRouter.get("/applicant", requireRole("Applicant", "DepartmentHead"), controller.applicant);
