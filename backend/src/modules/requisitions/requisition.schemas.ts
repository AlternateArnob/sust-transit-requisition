import { z } from "zod";
import {
  MAX_NAME_LENGTH,
  MAX_PURPOSE_LENGTH,
  MAX_TRIPS_PER_REQUISITION,
  REQUESTED_VEHICLE_CATEGORIES,
  REQUISITION_TYPES,
} from "../../config/constants.js";
import { calendarDate, timeOfDay } from "../../http/fields.js";

// Request shapes of Part 1 §12.7. The schemas only check structure and format; the rules that
// differ between a draft and a submission (what is required, the 3-hour limit, Personal = one
// trip, past dates) live in requisition.validation.ts so one submission reports every problem.

const optionalText = (max: number, message: string) =>
  z.string().trim().max(max, message).nullish();

/** "Same as requester" unchecked: the person who will actually travel (§12.7). */
export const transportUserSchema = z.strictObject({
  fullName: optionalText(MAX_NAME_LENGTH, "Keep the name under 151 characters."),
  designation: optionalText(MAX_NAME_LENGTH, "Keep the designation under 151 characters."),
  mobile: optionalText(30, "Keep the number under 31 characters."),
});

export const tripInputSchema = z.strictObject({
  /** Reused for the same trip when a draft is edited; ignored on create. */
  id: z.uuid("Invalid trip id.").optional(),
  date: calendarDate().nullish(),
  startTime: timeOfDay().nullish(),
  endTime: timeOfDay().nullish(),
  vehicleCategory: z
    .enum(REQUESTED_VEHICLE_CATEGORIES, "Choose a valid vehicle category.")
    .default("Any"),
  /** Personal requisitions: where to. */
  destination: optionalText(200, "Keep the destination under 201 characters."),
  /** Departmental/Official and Club: the whole route in one text box. */
  routeText: optionalText(2000, "Keep the route under 2001 characters."),
});

/** Fields shared by creating and editing. `purpose` is only required when submitting. */
const requisitionFields = {
  requisitionType: z.enum(REQUISITION_TYPES, "Choose a requisition type."),
  purpose: z
    .string()
    .trim()
    .max(MAX_PURPOSE_LENGTH, "Keep the purpose under 2001 characters.")
    .optional(),
  declarationConfirmed: z.boolean().optional(),
  transportUser: transportUserSchema.optional(),
  trips: z
    .array(tripInputSchema)
    .max(
      MAX_TRIPS_PER_REQUISITION,
      `A requisition can have at most ${MAX_TRIPS_PER_REQUISITION} trips.`,
    )
    .default([]),
};

export const REQUISITION_MODES = ["draft", "submit"] as const;
export type RequisitionMode = (typeof REQUISITION_MODES)[number];

export const createRequisitionBody = z.strictObject({
  mode: z.enum(REQUISITION_MODES, 'Send mode "draft" or "submit".'),
  ...requisitionFields,
});

/** Editing a draft: the same fields; `mode` is accepted and ignored (§12.7). */
export const updateDraftBody = z.strictObject({
  mode: z.enum(REQUISITION_MODES).optional(),
  ...requisitionFields,
});

/** Submitting a stored draft: the declaration is not stored, so it comes with the request. */
export const submitDraftBody = z.strictObject({
  declarationConfirmed: z.boolean().optional(),
});

/** `TRS-2026-001`; the number widens past 999 (`TRS-2026-1000`). */
export const requisitionIdParams = z.strictObject({
  id: z.string().regex(/^TRS-\d{4}-\d{3,}$/, "Invalid application number."),
});

export type TripInput = z.output<typeof tripInputSchema>;
export type TransportUserInput = z.output<typeof transportUserSchema>;
export type CreateRequisitionBody = z.output<typeof createRequisitionBody>;
export type UpdateDraftBody = z.output<typeof updateDraftBody>;
export type SubmitDraftBody = z.output<typeof submitDraftBody>;
