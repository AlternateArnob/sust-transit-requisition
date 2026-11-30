import { z } from "zod";
import { requisitionIdParams } from "../requisitions/requisition.schemas.js";

export const driverSlipParams = z.strictObject({
  ...requisitionIdParams.shape,
  driverId: z.uuid("Invalid driver id."),
});

/** `POST /requisitions/:id/duty-slips` (Part 1 §12.13). */
export const generateDutySlipBody = z.strictObject({
  driverId: z.uuid("Invalid driver id."),
});

export type GenerateDutySlipBody = z.output<typeof generateDutySlipBody>;
