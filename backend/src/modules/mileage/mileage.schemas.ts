import { z } from "zod";
import { paginationShape } from "../../http/pagination.js";

/** `POST /trips/:tripId/mileage`: kilometres, more than zero, kept to two decimals (DECIMAL(8,2)). */
export const recordMileageBody = z.strictObject({
  distanceKm: z
    .number("Enter the distance in kilometres.")
    .min(0.01, "The distance must be greater than zero.")
    .max(999999.99, "The distance is too large.")
    .transform((value) => Math.round(value * 100) / 100),
});

export const mileageListQuery = z.strictObject({ ...paginationShape });

export type RecordMileageBody = z.output<typeof recordMileageBody>;
export type MileageListQuery = z.output<typeof mileageListQuery>;
