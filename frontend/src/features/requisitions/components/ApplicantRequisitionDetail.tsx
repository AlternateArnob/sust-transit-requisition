import { Download, Pencil } from "lucide-react";

import ApplicationView from "@/features/requisitions/components/view/ApplicationView";
import { canGenerateSlips } from "@/features/slips/utils/dutySlipUtils";
import Button from "@/shared/ui/Button";
import { FORM_SECTION_CLASS, FORM_SECTION_TITLE_CLASS } from "@/shared/ui/formStyles";
import type { Requisition, UserAccount } from "@/types";

interface ApplicantRequisitionDetailProps {
  requisition: Requisition;
  /** The applicant's own account, for the signature on file. */
  requester?: UserAccount;
  onDownloadConfirmationSlip: () => void;
  /** Opens the edit-and-resubmit form for a requisition that was sent back. */
  onEditAndResubmit?: () => void;
}

/**
 * Read-only requisition detail for the applicant. Deliberately
 * separate from the admin-facing `RequisitionDetail`, which exposes
 * approve/reject/allocate actions that must never be reachable from an
 * applicant's own view of their requisition.
 */
export default function ApplicantRequisitionDetail({
  requisition,
  requester,
  onDownloadConfirmationSlip,
  onEditAndResubmit,
}: ApplicantRequisitionDetailProps) {
  // "Final Approved" is retired; the confirmation slip is
  // available as soon as the Administrator has approved anything,
  // including a partially-approved multi-trip application (FRD §20
  // shows per-trip Approved/Rejected/Pending on the same slip).
  //
  // This used to be its own copy of the same condition
  // as RequisitionDetail.tsx and RequisitionsPage.tsx; now all three
  // share canGenerateSlips() so they can't drift apart.
  const canDownloadConfirmationSlip = canGenerateSlips(requisition);

  const returnedNotice =
    requisition.status === "Information Requested" ? (
      <div
        role="note"
        className="rounded-md border border-form-warn-border bg-form-warn-bg px-4 py-3 text-sm text-form-warn-text"
      >
        <p className="font-semibold">
          Returned for correction
          {requisition.sentBackBy ? ` by ${requisition.sentBackBy}` : ""}
        </p>
        <p className="mt-1">
          {requisition.sendBackNote ??
            requisition.trips[0]?.rejectionRemarks ??
            "No note was added. Please review your application and resubmit."}
        </p>
        {onEditAndResubmit ? (
          <Button icon={Pencil} size="sm" className="mt-3" onClick={onEditAndResubmit}>
            Edit and Resubmit
          </Button>
        ) : null}
      </div>
    ) : null;

  return (
    <div className="space-y-7">
      <ApplicationView
        requisition={requisition}
        viewer="applicant"
        fallbackSignatureUrl={requester?.signatureUrl}
        notices={returnedNotice}
      />

      <div className={FORM_SECTION_CLASS}>
        <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-3`}>Documents</h2>

        {canDownloadConfirmationSlip ? (
          <Button icon={Download} onClick={onDownloadConfirmationSlip}>
            Download Confirmation Slip
          </Button>
        ) : (
          <p className="text-sm text-form-muted">
            The confirmation slip becomes available once the Transport Administrator approves at
            least one trip.
          </p>
        )}
      </div>
    </div>
  );
}
