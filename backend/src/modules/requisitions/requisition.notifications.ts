import type { ApplicantProfile, RequisitionType } from "../../config/constants.js";
import type { DbExecutor } from "../../db/transaction.js";
import {
  findHeadsForRequisition,
  findSuperAdmins,
  findTransportInCharge,
  notifyUsers,
} from "../../services/notify.js";

// Notifications created when a requisition is submitted (Part 1 §13, rows 1-2 and the
// "no Department Head" row). They are written inside the submitting transaction.

export interface SubmittedRequisition {
  id: string;
  requesterId: string;
  requesterName: string;
  requisitionType: RequisitionType;
  department: string | null;
  /** With the department, tells which unit the requisition is routed to (Officers: an office). */
  applicantProfile: ApplicantProfile | null;
  /** The unit it was routed to at submit; the heads are the holders of an authority on it. */
  routingUnitId: number | null;
  tripCount: number;
  /** True when the requisition goes to a Department Head first (§11.3). */
  needsRecommendation: boolean;
}

const tripsLabel = (count: number): string => (count === 1 ? "1 trip" : `${count} trips`);

export async function notifyRequisitionSubmitted(
  executor: DbExecutor,
  requisition: SubmittedRequisition,
): Promise<void> {
  const link = { linkType: "requisition", linkId: requisition.id } as const;
  const dedupePrefix = `requisition.submitted:${requisition.id}`;

  if (!requisition.needsRecommendation) {
    await notifyUsers(executor, await findTransportInCharge(executor), {
      type: "New Requisition",
      message: `${requisition.requesterName} submitted a ${requisition.requisitionType} requisition (${tripsLabel(requisition.tripCount)})`,
      ...link,
      dedupePrefix,
    });
    return;
  }

  const heads = await findHeadsForRequisition(
    executor,
    {
      routing_unit_id: requisition.routingUnitId,
      department: requisition.department,
      applicant_profile: requisition.applicantProfile,
    },
    requisition.requesterId,
  );
  if (heads.length > 0) {
    await notifyUsers(executor, heads, {
      type: "New Requisition",
      message: `${requisition.requesterName} submitted an official requisition (${requisition.requisitionType}) awaiting your recommendation.`,
      ...link,
      dedupePrefix,
    });
    return;
  }

  // Nobody can recommend it: the submission still goes through, but it must not get lost (§11.11).
  await notifyUsers(executor, await findSuperAdmins(executor), {
    type: "Configuration",
    message: `No Department Head is configured for ${requisition.department ?? "this requester's department"}.`,
    ...link,
    dedupePrefix: `${dedupePrefix}:no-head`,
  });
}

/**
 * Part 1 §13 "Applicant resubmits": the in-scope heads (when it is routed to them again) or every
 * active Transport In-Charge. No dedupe key: a requisition can be resubmitted more than once.
 */
export async function notifyRequisitionResubmitted(
  executor: DbExecutor,
  requisition: SubmittedRequisition,
): Promise<void> {
  const link = { linkType: "requisition", linkId: requisition.id } as const;
  const message = `${requisition.requesterName} resubmitted a corrected ${requisition.requisitionType} requisition (${tripsLabel(requisition.tripCount)}).`;

  if (!requisition.needsRecommendation) {
    await notifyUsers(executor, await findTransportInCharge(executor), {
      type: "Resubmission",
      message,
      ...link,
    });
    return;
  }
  const heads = await findHeadsForRequisition(
    executor,
    {
      routing_unit_id: requisition.routingUnitId,
      department: requisition.department,
      applicant_profile: requisition.applicantProfile,
    },
    requisition.requesterId,
  );
  if (heads.length > 0) {
    await notifyUsers(executor, heads, { type: "Resubmission", message, ...link });
    return;
  }
  await notifyUsers(executor, await findSuperAdmins(executor), {
    type: "Configuration",
    message: `No Department Head is configured for ${requisition.department ?? "this requester's department"}.`,
    ...link,
  });
}
