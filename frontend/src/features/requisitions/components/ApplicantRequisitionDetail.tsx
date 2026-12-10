import { Download, Pencil } from "lucide-react";

import ApplicationView from "@/features/requisitions/components/view/ApplicationView";
import ViewNotice from "@/features/requisitions/components/view/ViewNotice";
import ViewSection from "@/features/requisitions/components/view/ViewSection";
import { CONFIRMATION_SLIP_PENDING } from "@/features/requisitions/utils/applicationView";
import { canGenerateSlips } from "@/features/slips/utils/dutySlipUtils";
import Button from "@/shared/ui/Button";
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
 * Read-only requisition detail for the applicant: the same `ApplicationView`, notices and Documents
 * section every role gets. Deliberately separate from the admin-facing `RequisitionDetail`, which
 * exposes approve/reject/allocate actions that must never be reachable from an applicant's view.
 */
export default function ApplicantRequisitionDetail({
  requisition,
  requester,
  onDownloadConfirmationSlip,
  onEditAndResubmit,
}: ApplicantRequisitionDetailProps) {
  // Available as soon as the Administrator has approved anything, including a partially-approved
  // multi-trip application (FRD §20). Shared with the Transport Office's view via canGenerateSlips().
  const canDownloadConfirmationSlip = canGenerateSlips(requisition);

  const returnedNotice =
    requisition.status === "Information Requested" ? (
      <ViewNotice
        title={`Returned for correction${requisition.sentBackBy ? ` by ${requisition.sentBackBy}` : ""}`}
        action={
          onEditAndResubmit ? (
            <Button icon={Pencil} size="sm" onClick={onEditAndResubmit}>
              Edit and Resubmit
            </Button>
          ) : null
        }
      >
        {requisition.sendBackNote ??
          requisition.trips[0]?.rejectionRemarks ??
          "No note was added. Please review your application and resubmit."}
      </ViewNotice>
    ) : null;

  return (
    <ApplicationView
      requisition={requisition}
      viewer="applicant"
      fallbackSignatureUrl={requester?.signatureUrl}
      notices={returnedNotice}
      documents={
        <ViewSection view="documents" title="Documents">
          {canDownloadConfirmationSlip ? (
            <Button icon={Download} variant="secondary" onClick={onDownloadConfirmationSlip}>
              Download Confirmation Slip
            </Button>
          ) : (
            <p className="text-sm text-form-muted">{CONFIRMATION_SLIP_PENDING}</p>
          )}
        </ViewSection>
      }
    />
  );
}
