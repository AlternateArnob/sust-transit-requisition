import { Router } from "express";
import { canSendBackToTransportInCharge } from "../../domain/permissions.js";
import { authenticate, requireCapability } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { tripIdParams } from "../allocations/allocation.schemas.js";
import * as controller from "./administrator.controller.js";
import { rejectBody } from "./requisition.schemas.js";

/**
 * The Transport Administrator's trip decisions, mounted at `/trips` next to the In-Charge's
 * allocation routes (Part 1 §12.9). Super Admin is view-only: 403.
 */
export const administratorTripsRouter = Router();

administratorTripsRouter.use(authenticate(), requireCapability(canSendBackToTransportInCharge));

const params = validate({ params: tripIdParams });
administratorTripsRouter.post("/:tripId/approve", params, controller.approveTrip);
administratorTripsRouter.post(
  "/:tripId/reject",
  validate({ params: tripIdParams, body: rejectBody }),
  controller.rejectTrip,
);
administratorTripsRouter.post("/:tripId/reset-decision", params, controller.resetDecision);
