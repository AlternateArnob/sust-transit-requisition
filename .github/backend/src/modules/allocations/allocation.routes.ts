import { Router } from "express";
import { canAssignVehicleAndForward } from "../../domain/permissions.js";
import { authenticate, requireCapability } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./allocation.controller.js";
import { assignVehicleBody, tripIdParams } from "./allocation.schemas.js";

/** Trip actions, mounted at `/trips` (Part 1 §12.9). Later steps add the Administrator's here. */
export const tripsRouter = Router();

tripsRouter.use(authenticate());

const inCharge = requireCapability(canAssignVehicleAndForward);
const params = validate({ params: tripIdParams });

tripsRouter.get("/:tripId/vehicle-options", inCharge, params, controller.vehicleOptions);
tripsRouter.put(
  "/:tripId/allocation",
  inCharge,
  validate({ params: tripIdParams, body: assignVehicleBody }),
  controller.assign,
);
tripsRouter.delete("/:tripId/allocation", inCharge, params, controller.remove);
