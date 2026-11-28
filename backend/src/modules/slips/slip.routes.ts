import { Router } from "express";
import {
  canDownloadDriverSlip,
  canGenerateDutySlip,
  isAdminRole,
} from "../../domain/permissions.js";
import { requireCapability, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { requisitionIdParams } from "../requisitions/requisition.schemas.js";
import * as controller from "./slip.controller.js";
import { driverSlipParams, generateDutySlipBody } from "./slip.schemas.js";

/**
 * Slip routes (Part 1 §12.13). Mounted inside the requisitions router, after `authenticate`, so
 * `/requisitions/:id/...` is not read as a requisition number.
 */
export const slipsRouter = Router();

const params = validate({ params: requisitionIdParams });

slipsRouter.get(
  "/:id/confirmation-slip",
  requireRole("Applicant", "DepartmentHead", "TransportAdministrator"),
  params,
  controller.confirmationSlip,
);
slipsRouter.get(
  "/:id/duty-slips",
  requireCapability(isAdminRole),
  params,
  controller.listDutySlips,
);
slipsRouter.post(
  "/:id/duty-slips",
  requireCapability(canGenerateDutySlip),
  validate({ params: requisitionIdParams, body: generateDutySlipBody }),
  controller.generateDutySlip,
);
slipsRouter.get(
  "/:id/duty-slips/:driverId/data",
  requireCapability(canDownloadDriverSlip),
  validate({ params: driverSlipParams }),
  controller.dutySlipData,
);
