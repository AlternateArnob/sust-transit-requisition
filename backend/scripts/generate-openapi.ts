import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stringify } from "yaml";
import { z } from "zod";
import { env } from "../src/config/env.js";
import { listAuditLogsQuery } from "../src/modules/audit/audit.schemas.js";
import { cleanupQuery } from "../src/modules/maintenance/maintenance.schemas.js";
import {
  loginBody,
  registerBody,
  resendOtpBody,
  verifyOtpBody,
} from "../src/modules/auth/auth.schemas.js";
import { assignVehicleBody } from "../src/modules/allocations/allocation.schemas.js";
import {
  createDriverBody,
  listDriversQuery,
  updateDriverBody,
} from "../src/modules/drivers/driver.schemas.js";
import {
  createDesignationBody,
  createPersonBody,
  createUnitBody,
  listDesignationsQuery,
  assignAuthorityBody,
  listAuthoritiesQuery,
  listPeopleQuery,
  listUnitsQuery,
  updateDesignationBody,
  updatePersonBody,
  deactivatePersonBody,
  resetAccountBody,
  updateUnitBody,
} from "../src/modules/directory/directory.schemas.js";
import { mileageListQuery, recordMileageBody } from "../src/modules/mileage/mileage.schemas.js";
import { notificationListQuery } from "../src/modules/notifications/notification.schemas.js";
import {
  createOffDayBody,
  listOffDaysQuery,
  updateOffDayBody,
} from "../src/modules/offDays/offDay.schemas.js";
import { adminListQuery } from "../src/modules/requisitions/adminRequisition.schemas.js";
import {
  createRequisitionBody,
  recommendBody,
  rejectBody,
  resubmitBody,
  sendBackBody,
  sendBackToInChargeBody,
  submitDraftBody,
  updateDraftBody,
} from "../src/modules/requisitions/requisition.schemas.js";
import { generateDutySlipBody } from "../src/modules/slips/slip.schemas.js";
import {
  putTransportScheduleBody,
  scheduleLookupQuery,
} from "../src/modules/transportSchedule/transportSchedule.schemas.js";
import { changePasswordBody, updateProfileBody } from "../src/modules/users/profile.schemas.js";
import {
  createPersonAccountBody,
  createUserBody,
  deactivateUserBody,
  deleteUserBody,
  listUsersQuery,
  updateUserBody,
} from "../src/modules/users/user.admin.schemas.js";
import {
  createVehicleBody,
  listVehiclesQuery,
  updateVehicleBody,
} from "../src/modules/vehicles/vehicle.schemas.js";
import { componentSchemas, ref } from "./openapi/schemas.js";

// Builds docs/openapi.yaml (Part 2 Step 22). Request bodies, query strings and their rules come
// straight from the Zod schemas the server validates with, so they cannot drift; responses use the
// hand-written schemas in ./openapi/schemas.ts. `npm run openapi` regenerates the file, and
// tests/integration/openapi.test.ts fails when a registered route is missing from it.

type Json = Record<string, unknown>;
type Auth = "none" | "bearer" | "onboarding" | "cookie" | "cleanup";

interface Operation {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  tag: string;
  summary: string;
  auth: Auth;
  /** Who may call it (documentation; the server enforces it). */
  roles?: string;
  body?: z.ZodType | "multipart";
  query?: z.ZodType;
  /** Success responses: status -> schema name (or null for an empty body). */
  ok: Record<number, string | Json | null>;
  /** Extra error statuses beyond the ones every operation of its kind gets. */
  errors?: number[];
}

const ALL = "Applicant, DepartmentHead, TransportInCharge, TransportAdministrator, SuperAdmin";
const STAFF = "TransportInCharge, TransportAdministrator, SuperAdmin";
const APPLICANTS = "Applicant, DepartmentHead";

const o = (op: Operation): Operation => op;

const operations: Operation[] = [
  // --- meta -----------------------------------------------------------------------------------
  o({
    method: "get",
    path: "/health",
    tag: "Meta",
    summary: "Liveness and database check",
    auth: "none",
    ok: { 200: "Health", 503: "Health" },
  }),
  o({
    method: "get",
    path: "/version",
    tag: "Meta",
    summary: "Build version",
    auth: "none",
    ok: { 200: "Version" },
  }),

  o({
    method: "post",
    path: "/internal/cleanup",
    tag: "Meta",
    summary:
      "Purge expired OTP challenges and refresh tokens and orphan files (for a scheduled job; 404 when CLEANUP_TOKEN is not set)",
    auth: "cleanup",
    query: cleanupQuery,
    ok: { 200: "CleanupResult" },
    errors: [404],
  }),

  // --- auth -----------------------------------------------------------------------------------
  o({
    method: "post",
    path: "/auth/register",
    tag: "Auth",
    summary:
      "Register an applicant and email a one-time code. Only for people in the university directory: an unlisted or inactive email is 422 EMAIL_NOT_IN_DIRECTORY",
    auth: "none",
    body: registerBody,
    ok: { 202: "OtpDispatch" },
    errors: [409, 429],
  }),
  o({
    method: "post",
    path: "/auth/otp/verify",
    tag: "Auth",
    summary:
      "Verify the emailed code; returns an onboarding token (422 EMAIL_NOT_IN_DIRECTORY if the person has left the directory since)",
    auth: "none",
    body: verifyOtpBody,
    ok: { 200: "OnboardingSession" },
    errors: [429],
  }),
  o({
    method: "post",
    path: "/auth/otp/resend",
    tag: "Auth",
    summary:
      "Send a new code (respects the resend cooldown; 422 EMAIL_NOT_IN_DIRECTORY if the person has left the directory)",
    auth: "none",
    body: resendOtpBody,
    ok: { 202: "OtpDispatch" },
    errors: [429],
  }),
  o({
    method: "post",
    path: "/auth/login",
    tag: "Auth",
    summary:
      "Log in; sets the refresh cookie. An unverified account or one that owes an email code gets a code; an account whose password a Super Admin typed gets an onboarding token and must choose its own password first",
    auth: "none",
    body: loginBody,
    ok: {
      200: { oneOf: [ref("LoginSession"), ref("LoginOtpRequired"), ref("LoginPasswordChange")] },
    },
    errors: [401, 403, 429],
  }),
  o({
    method: "post",
    path: "/auth/refresh",
    tag: "Auth",
    summary:
      "Rotate the refresh cookie and issue a new access token (needs X-Requested-With: fetch)",
    auth: "cookie",
    ok: { 200: "LoginSession" },
    errors: [401],
  }),
  o({
    method: "post",
    path: "/auth/logout",
    tag: "Auth",
    summary: "Revoke this browser's refresh token (needs X-Requested-With: fetch)",
    auth: "cookie",
    ok: { 204: null },
  }),
  o({
    method: "get",
    path: "/auth/me",
    tag: "Auth",
    summary: "The signed-in user, with nextStep while onboarding is incomplete",
    auth: "onboarding",
    roles: ALL,
    ok: { 200: "MeResponse" },
  }),

  // --- directory and profile ------------------------------------------------------------------
  o({
    method: "get",
    path: "/directory/departments",
    tag: "Directory",
    summary: "Department names",
    auth: "none",
    ok: { 200: "DirectoryList" },
  }),
  o({
    method: "get",
    path: "/directory/offices",
    tag: "Directory",
    summary: "Office names",
    auth: "none",
    ok: { 200: "DirectoryList" },
  }),
  o({
    method: "get",
    path: "/directory/units",
    tag: "Directory",
    summary: "List departments and offices with their short codes (Super Admin)",
    auth: "bearer",
    roles: "SuperAdmin",
    query: listUnitsQuery,
    ok: { 200: "DirectoryUnitList" },
  }),
  o({
    method: "post",
    path: "/directory/units",
    tag: "Directory",
    summary: "Add a department or an office",
    auth: "bearer",
    roles: "SuperAdmin",
    body: createUnitBody,
    ok: { 201: "DirectoryUnit" },
    errors: [409],
  }),
  o({
    method: "patch",
    path: "/directory/units/{id}",
    tag: "Directory",
    summary:
      "Edit a unit or switch it off or on. A new name is written to every account, head and requisition that uses the old one, in the same transaction (DIRECTORY_ITEM_IN_USE lists the active people and authorities that still use a unit you switch off)",
    auth: "bearer",
    roles: "SuperAdmin",
    body: updateUnitBody,
    ok: { 200: "DirectoryUnit" },
    errors: [404, 409],
  }),
  o({
    method: "delete",
    path: "/directory/units/{id}",
    tag: "Directory",
    summary:
      "Delete a department or office that nothing refers to. 409 DIRECTORY_ITEM_IN_USE lists the people (up to 50), authorities, requisitions and accounts that block it",
    auth: "bearer",
    roles: "SuperAdmin",
    ok: { 204: null },
    errors: [404, 409],
  }),
  o({
    method: "delete",
    path: "/directory/designations/{id}",
    tag: "Directory",
    summary:
      "Delete a designation that no person has. 409 DIRECTORY_ITEM_IN_USE lists the people (up to 50)",
    auth: "bearer",
    roles: "SuperAdmin",
    ok: { 204: null },
    errors: [404, 409],
  }),
  o({
    method: "get",
    path: "/directory/designations",
    tag: "Directory",
    summary: "List designations (Super Admin)",
    auth: "bearer",
    roles: "SuperAdmin",
    query: listDesignationsQuery,
    ok: { 200: "DesignationList" },
  }),
  o({
    method: "post",
    path: "/directory/designations",
    tag: "Directory",
    summary: "Add a designation",
    auth: "bearer",
    roles: "SuperAdmin",
    body: createDesignationBody,
    ok: { 201: "Designation" },
    errors: [409],
  }),
  o({
    method: "patch",
    path: "/directory/designations/{id}",
    tag: "Directory",
    summary: "Rename a designation or switch it off or on (refused while active people hold it)",
    auth: "bearer",
    roles: "SuperAdmin",
    body: updateDesignationBody,
    ok: { 200: "Designation" },
    errors: [404, 409],
  }),
  o({
    method: "get",
    path: "/directory/people",
    tag: "Directory",
    summary: "Search the university directory",
    auth: "bearer",
    roles: "SuperAdmin",
    query: listPeopleQuery,
    ok: { 200: "DirectoryPersonPage" },
  }),
  o({
    method: "post",
    path: "/directory/people",
    tag: "Directory",
    summary:
      "Add a person (the email must use the profile's exact domain: student.sust.edu for a Student, sust.edu for a Teacher or Officer)",
    auth: "bearer",
    roles: "SuperAdmin",
    body: createPersonBody,
    ok: { 201: "DirectoryPerson" },
    errors: [409],
  }),
  o({
    method: "get",
    path: "/directory/template.csv",
    tag: "Directory",
    summary: "The CSV template for the directory import (header and two fictional rows)",
    auth: "bearer",
    roles: "SuperAdmin",
    ok: { 200: { description: "The template", contentType: "text/csv" } },
  }),
  o({
    method: "post",
    path: "/directory/import/preview",
    tag: "Directory",
    summary:
      "Check a directory CSV (multipart `file`, UTF-8, at most 1 MB and 2,000 rows) and store the preview for 30 minutes. Nothing is written yet",
    auth: "bearer",
    roles: "SuperAdmin",
    body: "multipart",
    ok: { 201: "DirectoryImportPreview" },
    errors: [413, 415, 429],
  }),
  o({
    method: "post",
    path: "/directory/import/{batchId}/confirm",
    tag: "Directory",
    summary:
      "Apply the valid rows of a preview in one transaction (the rows are checked again first). A second call returns the stored result",
    auth: "bearer",
    roles: "SuperAdmin",
    ok: { 200: "DirectoryImportResult" },
    errors: [404, 410],
  }),
  o({
    method: "get",
    path: "/directory/people/{id}",
    tag: "Directory",
    summary: "One person of the directory",
    auth: "bearer",
    roles: "SuperAdmin",
    ok: { 200: "DirectoryPerson" },
    errors: [404],
  }),
  o({
    method: "patch",
    path: "/directory/people/{id}",
    tag: "Directory",
    summary: "Edit a person's identity (not the email)",
    auth: "bearer",
    roles: "SuperAdmin",
    body: updatePersonBody,
    ok: { 200: "DirectoryPerson" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/directory/people/{id}/account",
    tag: "Directory",
    summary:
      "Create the person's account with a first password the Super Admin types: verified, linked to the person, no email code. The person must choose their own password at first login. Refused for an inactive person or one who already has an account",
    auth: "bearer",
    roles: "SuperAdmin",
    body: createPersonAccountBody,
    ok: { 201: "PublicUser" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/directory/people/{id}/deactivate",
    tag: "Directory",
    summary:
      "Deactivate a person. Without `confirm` it only lists the authorities that would end and the requisitions waiting for them. With `confirm: true` the authorities end, the person goes inactive and the linked account is switched off and every session ends at once",
    auth: "bearer",
    roles: "SuperAdmin",
    body: deactivatePersonBody,
    ok: { 200: "DirectoryPersonAccess" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/directory/people/{id}/reactivate",
    tag: "Directory",
    summary:
      "Reactivate a person. A linked account must prove its mailbox with an email code at its next login; password and signature are kept; authorities are not restored",
    auth: "bearer",
    roles: "SuperAdmin",
    ok: { 200: "DirectoryPerson" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/directory/people/{id}/reset-account",
    tag: "Directory",
    summary:
      "The mailbox passes to a new holder: new name (and designation, registration number, mobile) on the record; a linked account loses password, signature and mobile and every session, and starts again from an email code. Authorities stay",
    auth: "bearer",
    roles: "SuperAdmin",
    body: resetAccountBody,
    ok: { 200: "DirectoryAccountReset" },
    errors: [404, 409],
  }),
  o({
    method: "get",
    path: "/directory/authorities",
    tag: "Directory",
    summary:
      "Approval authorities with their history (who assigned and who ended them), newest first, filterable by person, unit and active state",
    auth: "bearer",
    roles: "SuperAdmin",
    query: listAuthoritiesQuery,
    ok: { 200: "DirectoryAuthorityPage" },
  }),
  o({
    method: "post",
    path: "/directory/authorities",
    tag: "Directory",
    summary:
      "Give a person approval authority on a department (Department Head) or an office (Office Head); the type follows the unit and the linked account becomes a Department Head. Refused for yourself (403), for an inactive person or unit and for an authority already held (409). A unit that is not the person's own needs `confirmScope: true`, otherwise 409 `SCOPE_CONFIRMATION_REQUIRED`",
    auth: "bearer",
    roles: "SuperAdmin",
    body: assignAuthorityBody,
    ok: { 201: "DirectoryAuthority" },
    errors: [403, 404, 409],
  }),
  o({
    method: "post",
    path: "/directory/authorities/{id}/revoke",
    tag: "Directory",
    summary:
      "End an approval authority (the row stays as history). When it was the person's last one, the linked account goes back to Applicant",
    auth: "bearer",
    roles: "SuperAdmin",
    ok: { 200: "DirectoryAuthority" },
    errors: [404, 409],
  }),
  o({
    method: "get",
    path: "/me",
    tag: "Profile",
    summary: "Own profile",
    auth: "bearer",
    roles: ALL,
    ok: { 200: "MeResponse" },
  }),
  o({
    method: "put",
    path: "/me/profile",
    tag: "Profile",
    summary: "Complete or update the own profile (an onboarding token may call it)",
    auth: "onboarding",
    roles: ALL,
    body: updateProfileBody,
    ok: { 200: "MeResponse" },
  }),
  o({
    method: "post",
    path: "/me/signature",
    tag: "Profile",
    summary: "Upload the signature (multipart `file`, PNG/JPEG) or JSON `signatureDataUrl`",
    auth: "onboarding",
    roles: ALL,
    body: "multipart",
    ok: { 200: obj({ hasSignature: { const: true }, signatureUrl: { type: "string" } }) },
    errors: [413],
  }),
  o({
    method: "put",
    path: "/me/password",
    tag: "Profile",
    summary: "Change the password (needs the current one)",
    auth: "bearer",
    roles: ALL,
    body: changePasswordBody,
    ok: { 204: null },
    errors: [429],
  }),

  // --- files ----------------------------------------------------------------------------------
  o({
    method: "get",
    path: "/files/{id}",
    tag: "Files",
    summary: "Download a signature or supporting document (access rules of §12.17; otherwise 404)",
    auth: "bearer",
    roles: ALL,
    ok: { 200: { description: "The file bytes" } },
    errors: [404],
  }),

  // --- users ----------------------------------------------------------------------------------
  o({
    method: "get",
    path: "/users",
    tag: "Users",
    summary: "List accounts",
    auth: "bearer",
    roles: "SuperAdmin",
    query: listUsersQuery,
    ok: { 200: "UserPage" },
  }),
  o({
    method: "post",
    path: "/users",
    tag: "Users",
    summary: "Create a Transport Office or Super Admin account",
    auth: "bearer",
    roles: "SuperAdmin",
    body: createUserBody,
    ok: { 201: "PublicUser" },
    errors: [409],
  }),
  o({
    method: "patch",
    path: "/users/{id}",
    tag: "Users",
    summary:
      "Update an account (name, mobile, role, active flag). Department Head is not a role to set here: it follows the approval authorities",
    auth: "bearer",
    roles: "SuperAdmin",
    body: updateUserBody,
    ok: { 200: "PublicUser" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/users/{id}/deactivate",
    tag: "Users",
    summary:
      "Deactivate any account. Without `confirm` it only lists the authorities that would end and the requisitions waiting for them. With `confirm: true` the authorities end, the account goes inactive and every session ends at once. Not yourself, not the last active Super Admin",
    auth: "bearer",
    roles: "SuperAdmin",
    body: deactivateUserBody,
    ok: { 200: "UserAccessReport" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/users/{id}/activate",
    tag: "Users",
    summary:
      "Activate any account. A self-registered account needs a new email code at its next login; an account a Super Admin created is activated directly. Refused while its directory person is inactive",
    auth: "bearer",
    roles: "SuperAdmin",
    ok: { 200: "PublicUser" },
    errors: [404, 409],
  }),
  o({
    method: "delete",
    path: "/users/{id}",
    tag: "Users",
    summary:
      'Delete any account permanently; the account\'s email is typed as confirmation. No history: removed completely. With history: erased and kept as "Deleted user". The directory person is never deleted. Not yourself, not the last active Super Admin',
    auth: "bearer",
    roles: "SuperAdmin",
    body: deleteUserBody,
    ok: { 200: "UserDeleteResult" },
    errors: [404, 409],
  }),

  // --- drivers --------------------------------------------------------------------------------
  o({
    method: "get",
    path: "/drivers",
    tag: "Drivers",
    summary: "List drivers",
    auth: "bearer",
    roles: STAFF,
    query: listDriversQuery,
    ok: { 200: "DriverList" },
  }),
  o({
    method: "post",
    path: "/drivers",
    tag: "Drivers",
    summary: "Create a driver",
    auth: "bearer",
    roles: STAFF,
    body: createDriverBody,
    ok: { 201: "Driver" },
  }),
  o({
    method: "patch",
    path: "/drivers/{id}",
    tag: "Drivers",
    summary: "Update a driver",
    auth: "bearer",
    roles: STAFF,
    body: updateDriverBody,
    ok: { 200: "Driver" },
    errors: [404],
  }),
  o({
    method: "post",
    path: "/drivers/{id}/deactivate",
    tag: "Drivers",
    summary: "Deactivate a driver (clears the vehicle link)",
    auth: "bearer",
    roles: STAFF,
    ok: { 200: "Driver" },
    errors: [404],
  }),
  o({
    method: "post",
    path: "/drivers/{id}/activate",
    tag: "Drivers",
    summary: "Reactivate a driver",
    auth: "bearer",
    roles: STAFF,
    ok: { 200: "Driver" },
    errors: [404],
  }),
  o({
    method: "delete",
    path: "/drivers/{id}",
    tag: "Drivers",
    summary: "Delete a driver that nothing refers to",
    auth: "bearer",
    roles: STAFF,
    ok: { 204: null },
    errors: [404, 409],
  }),

  // --- vehicles -------------------------------------------------------------------------------
  o({
    method: "get",
    path: "/vehicles",
    tag: "Vehicles",
    summary: "List vehicles",
    auth: "bearer",
    roles: STAFF,
    query: listVehiclesQuery,
    ok: { 200: "VehicleList" },
  }),
  o({
    method: "post",
    path: "/vehicles",
    tag: "Vehicles",
    summary: "Create a vehicle",
    auth: "bearer",
    roles: STAFF,
    body: createVehicleBody,
    ok: { 201: "Vehicle" },
    errors: [409],
  }),
  o({
    method: "get",
    path: "/vehicles/{id}",
    tag: "Vehicles",
    summary: "One vehicle with its driver and off-days",
    auth: "bearer",
    roles: STAFF,
    ok: { 200: "VehicleDetail" },
    errors: [404],
  }),
  o({
    method: "patch",
    path: "/vehicles/{id}",
    tag: "Vehicles",
    summary: "Update a vehicle (blocked while upcoming allocations conflict)",
    auth: "bearer",
    roles: STAFF,
    body: updateVehicleBody,
    ok: { 200: "Vehicle" },
    errors: [404, 409],
  }),
  o({
    method: "delete",
    path: "/vehicles/{id}",
    tag: "Vehicles",
    summary: "Delete a vehicle with no allocation history",
    auth: "bearer",
    roles: STAFF,
    ok: { 204: null },
    errors: [404, 409],
  }),

  // --- off-days and student-transport schedule ------------------------------------------------
  o({
    method: "get",
    path: "/off-days",
    tag: "Schedule",
    summary: "List vehicle off-days",
    auth: "bearer",
    roles: STAFF,
    query: listOffDaysQuery,
    ok: { 200: "OffDayList" },
  }),
  o({
    method: "post",
    path: "/off-days",
    tag: "Schedule",
    summary: "Create an off-day",
    auth: "bearer",
    roles: STAFF,
    body: createOffDayBody,
    ok: { 201: "OffDay" },
    errors: [404, 409],
  }),
  o({
    method: "patch",
    path: "/off-days/{id}",
    tag: "Schedule",
    summary: "Update an off-day",
    auth: "bearer",
    roles: STAFF,
    body: updateOffDayBody,
    ok: { 200: "OffDay" },
    errors: [404, 409],
  }),
  o({
    method: "delete",
    path: "/off-days/{id}",
    tag: "Schedule",
    summary: "Delete an off-day",
    auth: "bearer",
    roles: STAFF,
    ok: { 204: null },
    errors: [404],
  }),
  o({
    method: "get",
    path: "/transport-schedule",
    tag: "Schedule",
    summary: "Student-transport schedule of every vehicle",
    auth: "bearer",
    roles: STAFF,
    ok: { 200: "TransportScheduleList" },
  }),
  o({
    method: "put",
    path: "/transport-schedule/{vehicleId}",
    tag: "Schedule",
    summary: "Create or replace a vehicle's schedule (201 when created)",
    auth: "bearer",
    roles: STAFF,
    body: putTransportScheduleBody,
    ok: { 200: "TransportSchedule", 201: "TransportSchedule" },
    errors: [404, 409],
  }),
  o({
    method: "delete",
    path: "/transport-schedule/{vehicleId}",
    tag: "Schedule",
    summary: "Remove a vehicle's schedule",
    auth: "bearer",
    roles: STAFF,
    ok: { 204: null },
    errors: [404],
  }),
  o({
    method: "get",
    path: "/schedule/lookup",
    tag: "Schedule",
    summary: "Every vehicle's off-day, student-transport and allocation status on a date",
    auth: "bearer",
    roles: STAFF,
    query: scheduleLookupQuery,
    ok: { 200: "ScheduleLookup" },
  }),

  // --- requisitions: applicant ----------------------------------------------------------------
  o({
    method: "get",
    path: "/requisitions/next-number",
    tag: "Requisitions",
    summary: "Preview of the next application number",
    auth: "bearer",
    roles: ALL,
    ok: { 200: obj({ applicationNumber: { type: "string" } }) },
  }),
  o({
    method: "get",
    path: "/requisitions/mine",
    tag: "Requisitions",
    summary: "Own requisitions, newest first",
    auth: "bearer",
    roles: APPLICANTS,
    ok: { 200: "RequisitionList" },
  }),
  o({
    method: "post",
    path: "/requisitions",
    tag: "Requisitions",
    summary: "Create a draft or submit (mode); optional Idempotency-Key header",
    auth: "bearer",
    roles: APPLICANTS,
    body: createRequisitionBody,
    ok: { 201: "Requisition" },
    errors: [409],
  }),
  o({
    method: "get",
    path: "/requisitions/{id}",
    tag: "Requisitions",
    summary: "One requisition (owner, scoped head or Transport Office; drafts only for the owner)",
    auth: "bearer",
    roles: ALL,
    ok: { 200: "Requisition" },
    errors: [404],
  }),
  o({
    method: "put",
    path: "/requisitions/{id}",
    tag: "Requisitions",
    summary: "Edit a draft",
    auth: "bearer",
    roles: APPLICANTS,
    body: updateDraftBody,
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/requisitions/{id}/submit",
    tag: "Requisitions",
    summary: "Submit a draft",
    auth: "bearer",
    roles: APPLICANTS,
    body: submitDraftBody,
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "delete",
    path: "/requisitions/{id}",
    tag: "Requisitions",
    summary: "Delete an own draft",
    auth: "bearer",
    roles: APPLICANTS,
    ok: { 204: null },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/requisitions/{id}/supporting-document",
    tag: "Requisitions",
    summary: "Attach a supporting document (multipart `file`, PDF/PNG/JPEG, 5 MB)",
    auth: "bearer",
    roles: APPLICANTS,
    body: "multipart",
    ok: { 200: "Requisition" },
    errors: [404, 413],
  }),
  o({
    method: "put",
    path: "/requisitions/{id}/resubmit",
    tag: "Requisitions",
    summary: "Resubmit after Information Requested",
    auth: "bearer",
    roles: APPLICANTS,
    body: resubmitBody,
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),

  // --- requisitions: recommender --------------------------------------------------------------
  o({
    method: "get",
    path: "/recommender/inbox",
    tag: "Recommender",
    summary: "Requisitions waiting for the head's recommendation",
    auth: "bearer",
    roles: "DepartmentHead",
    ok: { 200: "RequisitionList" },
  }),
  o({
    method: "get",
    path: "/recommender/inbox/count",
    tag: "Recommender",
    summary: "Size of the inbox",
    auth: "bearer",
    roles: "DepartmentHead",
    ok: { 200: obj({ count: { type: "integer" } }) },
  }),
  o({
    method: "get",
    path: "/recommender/history",
    tag: "Recommender",
    summary: "Requisitions this head recommended",
    auth: "bearer",
    roles: "DepartmentHead",
    ok: { 200: "RequisitionList" },
  }),
  o({
    method: "post",
    path: "/requisitions/{id}/recommend",
    tag: "Recommender",
    summary: "Recommend",
    auth: "bearer",
    roles: "DepartmentHead",
    body: recommendBody,
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/requisitions/{id}/reject",
    tag: "Recommender",
    summary: "Reject (head)",
    auth: "bearer",
    roles: "DepartmentHead",
    body: rejectBody,
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/requisitions/{id}/send-back-to-applicant",
    tag: "Recommender",
    summary:
      "Ask the applicant for more information (head: note required; In-Charge: note optional)",
    auth: "bearer",
    roles: "DepartmentHead, TransportInCharge",
    body: sendBackBody,
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),

  // --- transport office -----------------------------------------------------------------------
  o({
    method: "get",
    path: "/admin/requisitions",
    tag: "Transport Office",
    summary: "Role-aware requisition list (queue, approved, rejected, all); never drafts",
    auth: "bearer",
    roles: STAFF,
    query: adminListQuery,
    ok: { 200: "AdminRequisitionPage" },
  }),
  o({
    method: "get",
    path: "/admin/requisitions/{id}",
    tag: "Transport Office",
    summary: "Full detail with mileage entries and slip history",
    auth: "bearer",
    roles: STAFF,
    ok: { 200: "RequisitionDetail" },
    errors: [404],
  }),
  o({
    method: "get",
    path: "/trips/{tripId}/vehicle-options",
    tag: "Transport Office",
    summary: "Every vehicle with its eligibility for this trip",
    auth: "bearer",
    roles: "TransportInCharge",
    ok: { 200: "VehicleOptionList" },
    errors: [404],
  }),
  o({
    method: "put",
    path: "/trips/{tripId}/allocation",
    tag: "Transport Office",
    summary: "Assign or reassign a vehicle (409 VEHICLE_NOT_ELIGIBLE with blockers)",
    auth: "bearer",
    roles: "TransportInCharge",
    body: assignVehicleBody,
    ok: { 200: "AssignResult" },
    errors: [404, 409],
  }),
  o({
    method: "delete",
    path: "/trips/{tripId}/allocation",
    tag: "Transport Office",
    summary: "Remove the allocation",
    auth: "bearer",
    roles: "TransportInCharge",
    ok: { 204: null },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/requisitions/{id}/forward",
    tag: "Transport Office",
    summary: "Forward to the Administrator (every trip needs a vehicle)",
    auth: "bearer",
    roles: "TransportInCharge",
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/trips/{tripId}/approve",
    tag: "Administrator",
    summary: "Approve a trip (re-checks the vehicle)",
    auth: "bearer",
    roles: "TransportAdministrator",
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/trips/{tripId}/reject",
    tag: "Administrator",
    summary: "Reject a trip (releases its allocation)",
    auth: "bearer",
    roles: "TransportAdministrator",
    body: rejectBody,
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/trips/{tripId}/reset-decision",
    tag: "Administrator",
    summary: "Reset an approved or rejected trip to Pending",
    auth: "bearer",
    roles: "TransportAdministrator",
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/requisitions/{id}/send-back-to-in-charge",
    tag: "Administrator",
    summary: "Send back to the In-Charge (remarks required; releases allocations)",
    auth: "bearer",
    roles: "TransportAdministrator",
    body: sendBackToInChargeBody,
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),

  // --- slips ----------------------------------------------------------------------------------
  o({
    method: "get",
    path: "/requisitions/{id}/confirmation-slip",
    tag: "Slips",
    summary: "Confirmation slip data (records a snapshot)",
    auth: "bearer",
    roles: "Applicant, DepartmentHead, TransportAdministrator",
    ok: { 200: "Slip" },
    errors: [404, 409],
  }),
  o({
    method: "get",
    path: "/requisitions/{id}/duty-slips",
    tag: "Slips",
    summary: "Eligible driver groups and slip history",
    auth: "bearer",
    roles: STAFF,
    ok: { 200: "Slip" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/requisitions/{id}/duty-slips",
    tag: "Slips",
    summary: "Generate or regenerate a duty slip (supersedes the previous one)",
    auth: "bearer",
    roles: "TransportAdministrator",
    body: generateDutySlipBody,
    ok: { 201: "Slip" },
    errors: [404, 409],
  }),
  o({
    method: "get",
    path: "/requisitions/{id}/duty-slips/{driverId}/data",
    tag: "Slips",
    summary: "Driver slip data for download; creates no record",
    auth: "bearer",
    roles: "TransportInCharge, TransportAdministrator",
    ok: { 200: "Slip" },
    errors: [404, 409],
  }),

  // --- completion and mileage -----------------------------------------------------------------
  o({
    method: "post",
    path: "/trips/{tripId}/complete",
    tag: "Mileage",
    summary: "Mark an approved trip completed (Transport In-Charge only)",
    auth: "bearer",
    roles: "TransportInCharge",
    ok: { 200: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "post",
    path: "/trips/{tripId}/mileage",
    tag: "Mileage",
    summary: "Record the distance of a completed trip",
    auth: "bearer",
    roles: "TransportInCharge, TransportAdministrator",
    body: recordMileageBody,
    ok: { 201: "Requisition" },
    errors: [404, 409],
  }),
  o({
    method: "get",
    path: "/mileage/awaiting",
    tag: "Mileage",
    summary:
      "Trips still without mileage: Completed ones, and Approved ones whose scheduled end (Dhaka time) has passed (`tripStatus`). Saving mileage for an Approved one completes it",
    auth: "bearer",
    roles: "TransportInCharge, TransportAdministrator",
    query: mileageListQuery,
    ok: { 200: "MileageList" },
  }),
  o({
    method: "get",
    path: "/mileage/mine",
    tag: "Mileage",
    summary: "Own requisitions' mileage status and entries",
    auth: "bearer",
    roles: APPLICANTS,
    ok: { 200: "MileageList" },
  }),
  o({
    method: "get",
    path: "/mileage",
    tag: "Mileage",
    summary: "Recorded mileage entries",
    auth: "bearer",
    roles: STAFF,
    query: mileageListQuery,
    ok: { 200: "MileageList" },
  }),

  // --- notifications --------------------------------------------------------------------------
  o({
    method: "get",
    path: "/notifications",
    tag: "Notifications",
    summary: "Own notifications, newest first",
    auth: "bearer",
    roles: ALL,
    query: notificationListQuery,
    ok: { 200: "NotificationPage" },
  }),
  o({
    method: "get",
    path: "/notifications/unread-count",
    tag: "Notifications",
    summary: "Unread counts",
    auth: "bearer",
    roles: ALL,
    ok: { 200: "UnreadCount" },
  }),
  o({
    method: "post",
    path: "/notifications/read-all",
    tag: "Notifications",
    summary: "Mark every own notification read",
    auth: "bearer",
    roles: ALL,
    ok: { 204: null },
  }),
  o({
    method: "post",
    path: "/notifications/{id}/read",
    tag: "Notifications",
    summary: "Mark one own notification read",
    auth: "bearer",
    roles: ALL,
    ok: { 200: "Notification" },
    errors: [404],
  }),

  // --- dashboards and audit -------------------------------------------------------------------
  o({
    method: "get",
    path: "/dashboard/operations",
    tag: "Dashboard",
    summary: "Fleet and queue overview",
    auth: "bearer",
    roles: STAFF,
    ok: { 200: "OperationsDashboard" },
  }),
  o({
    method: "get",
    path: "/dashboard/applicant",
    tag: "Dashboard",
    summary: "Own requisition overview",
    auth: "bearer",
    roles: APPLICANTS,
    ok: { 200: "ApplicantDashboard" },
  }),
  o({
    method: "get",
    path: "/audit-logs",
    tag: "Audit",
    summary: "Read-only audit trail",
    auth: "bearer",
    roles: "SuperAdmin",
    query: listAuditLogsQuery,
    ok: { 200: "AuditLogPage" },
  }),
];

// --- helpers used by the table above (function declarations are hoisted) -----------------------

function obj(properties: Record<string, Json>): Json {
  return { type: "object", properties, required: Object.keys(properties) };
}

// --- building the document ---------------------------------------------------------------------

/** A Zod schema as the JSON Schema of what a client may send. */
function inputSchema(schema: z.ZodType): Json {
  const json = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Json;
  delete json.$schema;
  return json;
}

const ERROR_TEXT: Record<number, string> = {
  401: "Missing or expired access token (UNAUTHENTICATED)",
  403: "The role may not do this, or the account is deactivated (FORBIDDEN)",
  404: "Not found, or not visible to the caller (NOT_FOUND)",
  409: "The current state does not allow this (INVALID_STATE, CONFLICT, ...)",
  410: "The preview has expired (IMPORT_EXPIRED)",
  413: "Upload too large (PAYLOAD_TOO_LARGE)",
  415: "Not a CSV upload (UNSUPPORTED_MEDIA_TYPE)",
  422: "Validation failed (VALIDATION_ERROR); details lists each field",
  429: "Rate limited (RATE_LIMITED); details.retryAfterSeconds",
};

const errorResponse = (status: number): Json => ({
  description: ERROR_TEXT[status] ?? "Error",
  content: { "application/json": { schema: ref("Error") } },
});

function pathParameters(pathTemplate: string): Json[] {
  return [...pathTemplate.matchAll(/\{(\w+)\}/g)].map((match) => {
    const name = match[1]!;
    const isRequisition = pathTemplate.startsWith("/requisitions/") && name === "id";
    return {
      name,
      in: "path",
      required: true,
      schema: isRequisition
        ? { type: "string", description: "Application number, e.g. TRS-2026-001" }
        : { type: "string", format: "uuid" },
    };
  });
}

function queryParameters(schema: z.ZodType): Json[] {
  const json = inputSchema(schema) as { properties?: Record<string, Json>; required?: string[] };
  return Object.entries(json.properties ?? {}).map(([name, property]) => ({
    name,
    in: "query",
    required: (json.required ?? []).includes(name),
    schema: property,
  }));
}

function buildOperation(op: Operation): Json {
  const responses: Record<string, Json> = {};
  for (const [status, schema] of Object.entries(op.ok)) {
    if (schema === null) responses[status] = { description: "No content" };
    else if (typeof schema === "string") {
      responses[status] = {
        description: "Success",
        content: { "application/json": { schema: ref(schema) } },
      };
    } else if (typeof schema.contentType === "string") {
      responses[status] = {
        description: String(schema.description),
        content: { [schema.contentType]: { schema: { type: "string" } } },
      };
    } else if ("description" in schema && !("type" in schema) && !("oneOf" in schema)) {
      responses[status] = { description: String(schema.description) };
    } else {
      responses[status] = { description: "Success", content: { "application/json": { schema } } };
    }
  }

  const errors = new Set<number>(op.errors ?? []);
  if (op.auth !== "none") errors.add(401);
  if (op.roles && op.roles !== ALL) errors.add(403);
  if (op.body || op.query || op.path.includes("{")) errors.add(422);
  for (const status of [...errors].sort()) responses[String(status)] ??= errorResponse(status);

  const parameters = [...pathParameters(op.path), ...(op.query ? queryParameters(op.query) : [])];
  const security =
    op.auth === "none"
      ? []
      : op.auth === "cookie"
        ? [{ refreshCookie: [] }]
        : op.auth === "cleanup"
          ? [{ cleanupToken: [] }]
          : [{ bearerAuth: [] }];

  return {
    tags: [op.tag],
    summary: op.summary,
    ...(op.roles
      ? {
          description: `Roles: ${op.roles}.${op.auth === "onboarding" ? " An onboarding token is accepted." : ""}`,
        }
      : {}),
    operationId: `${op.method}${op.path.replace(/[{}]/g, "").replace(/(^|[/-])(\w)/g, (_m, _s, c: string) => c.toUpperCase())}`,
    ...(parameters.length > 0 ? { parameters } : {}),
    ...(op.body === "multipart"
      ? {
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  properties: { file: { type: "string", format: "binary" } },
                  required: ["file"],
                },
              },
            },
          },
        }
      : op.body
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: inputSchema(op.body) } },
            },
          }
        : {}),
    security,
    responses,
  };
}

export function buildDocument(): Json {
  const paths: Record<string, Record<string, Json>> = {};
  for (const op of operations) (paths[op.path] ??= {})[op.method] = buildOperation(op);

  return {
    openapi: "3.1.0",
    info: {
      title: "SUST Transit Requisition API",
      version: "1.0.0",
      description:
        "Generated by `npm run openapi` from the route table and the server's Zod schemas (Part 2, Step 22). " +
        "Dates are YYYY-MM-DD and times HH:mm; timestamps are ISO-8601 UTC. Every error uses the Error schema. " +
        "Access tokens are short-lived bearer tokens; the refresh token travels in an httpOnly cookie.",
    },
    servers: [{ url: env.API_BASE_PATH }],
    tags: [...new Set(operations.map((op) => op.tag))].map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        cleanupToken: {
          type: "http",
          scheme: "bearer",
          description: "The shared CLEANUP_TOKEN secret, not a user access token.",
        },
        refreshCookie: {
          type: "apiKey",
          in: "cookie",
          name: env.REFRESH_COOKIE_NAME,
          description: "Also send X-Requested-With: fetch.",
        },
      },
      schemas: componentSchemas,
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const target = path.resolve(import.meta.dirname, "../docs/openapi.yaml");
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, stringify(buildDocument(), { lineWidth: 0 }));
  console.log(`Wrote ${target} (${operations.length} operations)`);
}
