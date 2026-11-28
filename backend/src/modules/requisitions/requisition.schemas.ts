import { z } from "zod";
import {
  MAX_NAME_LENGTH,
  MAX_PURPOSE_LENGTH,
  MAX_TRIPS_PER_REQUISITION,
  REJECTION_REASONS,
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

/** Resubmitting a returned requisition: the same editable payload as editing a draft (§11.4). */
export const resubmitBody = updateDraftBody;

const note = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max + 1} characters.`)
    .optional();

/** `POST /requisitions/:id/recommend` (Part 1 §12.8). */
export const recommendBody = z.strictObject({ message: note(1000) });

/** `POST /requisitions/:id/reject`. */
export const rejectBody = z.strictObject({
  reason: z.enum(REJECTION_REASONS, "Choose a rejection reason."),
  remarks: note(1000),
});

/**
 * `POST /requisitions/:id/send-back-to-applicant`. Part 1 §12.8 names the head's field `remarks`
 * and the In-Charge's `note`; either name is accepted from either caller. Whether it is required
 * depends on the caller's role, so the service checks that.
 */
export const sendBackBody = z.strictObject({
  remarks: note(2000),
  note: note(2000),
});

/** `POST /requisitions/:id/send-back-to-in-charge`: the Administrator must say what to fix (§12.9). */
export const sendBackToInChargeBody = z.strictObject({
  remarks: z
    .string("Tell the Transport In-Charge what to fix.")
    .trim()
    .min(1, "Tell the Transport In-Charge what to fix.")
    .max(2000, "Keep this under 2001 characters."),
});

/** `TRS-2026-001`; the number widens past 999 (`TRS-2026-1000`). */
export const requisitionIdParams = z.strictObject({
  id: z.string().regex(/^TRS-\d{4}-\d{3,}$/, "Invalid application number."),
});

export type TripInput = z.output<typeof tripInputSchema>;
export type TransportUserInput = z.output<typeof transportUserSchema>;
export type CreateRequisitionBody = z.output<typeof createRequisitionBody>;
export type UpdateDraftBody = z.output<typeof updateDraftBody>;
export type ResubmitBody = z.output<typeof resubmitBody>;
export type RecommendBody = z.output<typeof recommendBody>;
export type RejectBody = z.output<typeof rejectBody>;
export type SendBackToInChargeBody = z.output<typeof sendBackToInChargeBody>;
export type SendBackBody = z.output<typeof sendBackBody>;
export type SubmitDraftBody = z.output<typeof submitDraftBody>;
