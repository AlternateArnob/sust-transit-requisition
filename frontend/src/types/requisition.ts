import type { MileageStatus } from "./mileage";
import type { Trip } from "./trip";
import type { ApplicantProfile } from "./user";

export type RequisitionType = "Personal" | "Departmental/Official" | "Club";

export const REQUISITION_TYPES: RequisitionType[] = ["Personal", "Departmental/Official", "Club"];

/**
 * The flat "Pending Approval" stage is now two
 * explicit stages matching FRD §7/§9/§19: a requisition sits with the
 * Transport In Charge until a vehicle is assigned to every trip and it's
 * forwarded, then with the Transport Administrator for the actual
 * approve/reject decision. "Final Approved" is retired — the FRD has no
 * separate sign-off step beyond the Administrator's per-trip decisions,
 * so "Approved"/"Partially Approved" are now themselves the terminal,
 * confirmation-slip-eligible states.
 */
/**
 * "Completed" added for FRD §7/§22: once every
 * trip on a requisition is either Completed or Rejected (i.e. nothing
 * left in Approved/Pending), the requisition itself is done. Mileage-
 * eligible requisitions have a further, more specific terminal state —
 * "Ready for Accounts" — that supersedes this once mileage is recorded;
 * the server moves the requisition to it.
 */
export type ApplicationStatus =
  | "Draft"
  | "Pending Recommendation"
  | "Information Requested"
  | "Recommended"
  | "Pending on Transport Office"
  | "Pending Administrator"
  | "Partially Approved"
  | "Approved"
  | "Completed"
  | "Ready for Accounts"
  | "Rejected";

/**
 * "Completed" added for FRD §22: Transport Office marks a trip
 * Completed once it's actually happened, independently of mileage (FRD
 * is explicit that "completion status and mileage shall be stored
 * separately"). Only reachable from "Approved".
 */
export type TripStatus = "Pending" | "Approved" | "Rejected" | "Completed";

export type ScheduleType = "Single" | "Recurring";

export type RejectionReason =
  "Vehicle unavailable" | "Driver unavailable" | "Schedule conflict" | "Other";

export const REJECTION_REASONS: readonly [RejectionReason, ...RejectionReason[]] = [
  "Vehicle unavailable",
  "Driver unavailable",
  "Schedule conflict",
  "Other",
];

export interface Requisition {
  id: string;
  requesterId: string;
  requesterName: string;
  department?: string;
  contactNumber?: string;
  requisitionType: RequisitionType;
  /**
   * Captured from the requester's account at
   * submission time (RequisitionForm.tsx), not editable afterward.
   * Needed because FRD §23 scopes mileage tracking narrower than
   * `requisitionType === "Personal"` alone can express — see
   * the server's mileage rule. Optional
   * because it isn't meaningful for Club/Society accounts (no
   * Teacher/Student/Officer profile) and because older stored
   * requisitions won't have it.
   */
  applicantProfile?: ApplicantProfile;
  purpose: string;
  startDate: string;
  endDate: string;
  scheduleType: ScheduleType;
  status: ApplicationStatus;
  /**
   * Set while the requisition waits for a recommendation but no one holds an active authority on
   * its department or office ("Waiting for authority assignment").
   */
  awaitingAuthority?: boolean;
  recommenderName?: string;
  /** The requester as recorded when the application was submitted. */
  requesterDesignation?: string;
  /** The requester's signature as saved on the application; needs the bearer token (`useFileUrl`). */
  requesterSignatureUrl?: string;
  /** The head as recorded when they recommended, not as the directory says now. */
  recommenderDesignation?: string;
  recommenderDepartment?: string;
  recommenderSignatureUrl?: string;
  /** Id of the Department Head who recommended this requisition, so the
   *  recommender can list "requisitions I recommended". */
  recommenderId?: string;
  /** Optional note the Department Head attached when recommending; shown
   *  to the Transport Office alongside the requisition. */
  recommenderMessage?: string;
  /** ISO timestamp of the recommendation. */
  recommendedAt?: string;
  /**
   * Set when the Transport Administrator sends the whole
   * application back to the Transport In Charge for rework (e.g. the
   * assigned vehicle turned out to be unsuitable). Cleared the next time
   * it's forwarded again so a stale reason doesn't linger after it's
   * been addressed.
   */
  transportOfficeRemarks?: string;
  /**
   * Set when the requisition is sent back to the applicant for correction
   * (by the Transport In-Charge or the Department/Office Head). The note is
   * optional, so only `sentBackAt` is guaranteed while the status is
   * "Information Requested". All three are cleared when the applicant
   * resubmits.
   */
  sendBackNote?: string;
  sentBackBy?: string;
  sentBackAt?: string;
  /** ISO timestamp of the latest resubmission after a send-back. */
  resubmittedAt?: string;
  /**
   * The optional file uploaded with the application (FRD §5.1). `supportingDocumentUrl` is
   * `/api/v1/files/:id`; it needs the bearer token, so it is opened as a blob (`useFileUrl`).
   */
  supportingDocumentName?: string;
  supportingDocumentUrl?: string;
  createdAt: string;
  trips: Trip[];
  /** Computed by the server; absent only on objects built outside the API. */
  mileageStatus?: MileageStatus;
}
