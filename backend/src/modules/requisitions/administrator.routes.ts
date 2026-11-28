import { Router } from "express";
import { canSendBackToTransportInCharge } from "../../domain/permissions.js";
import { requireCapability } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { tripIdParams } from "../allocations/allocation.schemas.js";
import * as controller from "./administrator.controller.js";
import { rejectBody } from "./requisition.schemas.js";

/**
 * The Transport Administrator's trip decisions, mounted at `/trips` next to the other trip
 * routers (Part 1 §12.9). `tripsRouter` authenticates every `/trips` request first. The role check
 * is per route, not router-wide, so it does not answer for the other routers mounted at `/trips`.
 * Super Admin is view-only: 403.
 */
export const administratorTripsRouter = Router();

const administrator = requireCapability(canSendBackToTransportInCharge);
const params = validate({ params: tripIdParams });
administratorTripsRouter.post("/:tripId/approve", administrator, params, controller.approveTrip);
administratorTripsRouter.post(
  "/:tripId/reject",
  administrator,
  validate({ params: tripIdParams, body: rejectBody }),
  controller.rejectTrip,
);
administratorTripsRouter.post(
  "/:tripId/reset-decision",
  administrator,
  params,
  controller.resetDecision,
);
