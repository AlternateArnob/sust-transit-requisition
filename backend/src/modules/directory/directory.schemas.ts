import { z } from "zod";
import { APPLICANT_PROFILES, DIRECTORY_KINDS } from "../../config/constants.js";
import { clearablePhoneNumber, phoneNumber } from "../../http/fields.js";
import { paginationShape } from "../../http/pagination.js";

// Super Admin directory management (Requirements v3 §3.2, §4, §17). Rules that depend on the
// profile live in `domain/directoryRules.ts`; these schemas check shapes only.

const boolFromQuery = z.enum(["true", "false"]).transform((value) => value === "true");
const id = z.number().int().positive();

const unitName = z.string().trim().min(1, "Name is required.").max(200);
const school = z.union([z.string().trim().max(200), z.null()]).transform((v) => (v ? v : null));
/** Upper-cased letters and digits, e.g. `CSE`. An empty string or `null` removes it. */
const shortCode = z.union([
  z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{2,20}$/, "Use 2 to 20 letters or digits.")
    .transform((v) => v.toUpperCase()),
  z.literal("").transform(() => null),
  z.null(),
]);

export const unitIdParams = z.strictObject({ id: z.coerce.number().int().positive() });

export const listUnitsQuery = z.strictObject({
  kind: z.enum(DIRECTORY_KINDS).optional(),
  isActive: boolFromQuery.optional(),
  q: z.string().trim().max(100).optional(),
});

export const createUnitBody = z.strictObject({
  kind: z.enum(DIRECTORY_KINDS, "Choose Department or Office."),
  name: unitName,
  shortCode: shortCode.optional(),
  school: school.optional(),
});

export const updateUnitBody = z.strictObject({
  name: unitName.optional(),
  shortCode: shortCode.optional(),
  school: school.optional(),
  isActive: z.boolean().optional(),
});

export const designationIdParams = unitIdParams;

export const listDesignationsQuery = z.strictObject({
  isActive: boolFromQuery.optional(),
  q: z.string().trim().max(100).optional(),
});

const designationName = z.string().trim().min(1, "Name is required.").max(150);

export const createDesignationBody = z.strictObject({ name: designationName });

export const updateDesignationBody = z.strictObject({
  name: designationName.optional(),
  isActive: z.boolean().optional(),
});

/** Lower-cased and trimmed, like the stored column. The domain rule is checked by the service. */
const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required.")
  .max(255)
  .pipe(z.email("Enter a valid email address."));
const fullName = z.string().trim().min(1, "Full name is required.").max(150);
const registrationNumber = z.string().trim().min(1).max(50);

export const personIdParams = z.strictObject({ id: z.uuid("Invalid person id.") });

export const createPersonBody = z.strictObject({
  email,
  fullName,
  profile: z.enum(
    APPLICANT_PROFILES,
    "Choose Student, Teacher or Staff/Officer (sent as Officer).",
  ),
  departmentId: id.optional(),
  officeId: id.optional(),
  designationId: id.optional(),
  registrationNumber: registrationNumber.optional(),
  mobile: phoneNumber("Enter a valid mobile number.").optional(),
});

export const deactivatePersonBody = z.strictObject({
  /** Without it the call only reports what deactivating would do. */
  confirm: z.boolean().optional(),
});

/** For a mailbox that passes to a new holder: who the new holder is. */
export const resetAccountBody = z.strictObject({
  fullName,
  designationId: id.optional(),
  registrationNumber: registrationNumber.optional(),
  mobile: phoneNumber("Enter a valid mobile number.").optional(),
});

/** The email is not here: it changes through its own verified flow (Requirements §12). */
export const updatePersonBody = z.strictObject({
  fullName: fullName.optional(),
  profile: z.enum(APPLICANT_PROFILES).optional(),
  departmentId: z.union([id, z.null()]).optional(),
  officeId: z.union([id, z.null()]).optional(),
  designationId: z.union([id, z.null()]).optional(),
  registrationNumber: z.union([registrationNumber, z.null()]).optional(),
  mobile: clearablePhoneNumber("Enter a valid mobile number."),
});

export const importBatchParams = z.strictObject({ batchId: z.uuid("Invalid import id.") });

export const listPeopleQuery = z.strictObject({
  q: z.string().trim().max(100).optional(),
  profile: z.enum(APPLICANT_PROFILES).optional(),
  unitId: z.coerce.number().int().positive().optional(),
  isActive: boolFromQuery.optional(),
  ...paginationShape,
});

/**
 * Assigns an authority on a unit: Department Head on a department, Office Head on an office (the
 * type follows the unit). A unit that is not the person's own department or office needs
 * `confirmScope: true`.
 */
export const assignAuthorityBody = z.strictObject({
  personId: z.uuid("Invalid person id."),
  unitId: id,
  confirmScope: z.boolean().optional(),
});

export const authorityIdParams = z.strictObject({ id: z.uuid("Invalid authority id.") });

export const listAuthoritiesQuery = z.strictObject({
  personId: z.uuid("Invalid person id.").optional(),
  unitId: z.coerce.number().int().positive().optional(),
  isActive: boolFromQuery.optional(),
  ...paginationShape,
});

export type ListUnitsQuery = z.infer<typeof listUnitsQuery>;
export type CreateUnitBody = z.infer<typeof createUnitBody>;
export type UpdateUnitBody = z.infer<typeof updateUnitBody>;
export type ListDesignationsQuery = z.infer<typeof listDesignationsQuery>;
export type CreateDesignationBody = z.infer<typeof createDesignationBody>;
export type UpdateDesignationBody = z.infer<typeof updateDesignationBody>;
export type CreatePersonBody = z.infer<typeof createPersonBody>;
export type DeactivatePersonBody = z.infer<typeof deactivatePersonBody>;
export type ResetAccountBody = z.infer<typeof resetAccountBody>;
export type UpdatePersonBody = z.infer<typeof updatePersonBody>;
export type ListPeopleQuery = z.infer<typeof listPeopleQuery>;
export type AssignAuthorityBody = z.infer<typeof assignAuthorityBody>;
export type ListAuthoritiesQuery = z.infer<typeof listAuthoritiesQuery>;
