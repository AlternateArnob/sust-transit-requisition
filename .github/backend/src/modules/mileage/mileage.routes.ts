import { Router } from "express";
import { canMarkTripCompleted, canRecordMileage, isAdminRole } from "../../domain/permissions.js";
import { authenticate, requireCapability, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { tripIdParams } from "../allocations/allocation.schemas.js";
import * as controller from "./mileage.controller.js";
import { mileageListQuery, recordMileageBody } from "./mileage.schemas.js";

/**
 * Trip completion and mileage entry, mounted at `/trips` beside the other trip routers (Part 1
 * §11.7, §12.14). `tripsRouter` authenticates every `/trips` request first; the role checks are per
 * route so this router does not answer for the others.
 */
export const mileageTripsRouter = Router();

mileageTripsRouter.post(
  "/:tripId/complete",
  requireCapability(canMarkTripCompleted),
  validate({ params: tripIdParams }),
  controller.complete,
);
mileageTripsRouter.post(
  "/:tripId/mileage",
  requireCapability(canRecordMileage),
  validate({ params: tripIdParams, body: recordMileageBody }),
  controller.record,
);

/** `/mileage/*` (Part 1 §12.14). */
export const mileageRouter = Router();
mileageRouter.use(authenticate());
const list = validate({ query: mileageListQuery });
mileageRouter.get("/awaiting", requireCapability(canRecordMileage), list, controller.awaiting);
mileageRouter.get("/mine", requireRole("Applicant", "DepartmentHead"), controller.mine);
mileageRouter.get("/", requireCapability(isAdminRole), list, controller.list);
