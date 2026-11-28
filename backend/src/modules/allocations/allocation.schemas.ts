import { z } from "zod";

export const tripIdParams = z.strictObject({ tripId: z.uuid("Invalid trip id.") });

/** `PUT /trips/:tripId/allocation` (Part 1 §12.9). The driver defaults to the vehicle's permanent one. */
export const assignVehicleBody = z.strictObject({
  vehicleId: z.uuid("Invalid vehicle id."),
  driverId: z.uuid("Invalid driver id.").nullish(),
});

export type AssignVehicleBody = z.output<typeof assignVehicleBody>;
