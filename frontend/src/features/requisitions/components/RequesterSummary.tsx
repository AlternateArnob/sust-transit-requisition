import type { Requisition } from "@/types";
import { RequisitionTypeBadge } from "@/shared/ui/StatusBadge";
import { formatDateRange } from "@/features/requisitions/utils/requisitionUtils";
import { SECTION_TITLE, SECTION_WRAP } from "./application/formTheme";
import { SupportingDocumentLink } from "./RequisitionFiles";

interface RequesterSummaryProps {
  requisition: Requisition;
}

export default function RequesterSummary({ requisition }: RequesterSummaryProps) {
  return (
    <div className={SECTION_WRAP}>
      <h2 className={`${SECTION_TITLE} mb-3`}>Requester Information</h2>
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <div className="border-b border-form-rule pb-1.5">
          <p className="text-xs font-medium text-form-muted">Requester</p>
          <p className="text-sm text-form-ink">{requisition.requesterName}</p>
        </div>

        <div className="border-b border-form-rule pb-1.5">
          <p className="text-xs font-medium text-form-muted">Type</p>
          <RequisitionTypeBadge type={requisition.requisitionType} />
        </div>

        {requisition.department && (
          <div className="border-b border-form-rule pb-1.5">
            <p className="text-xs font-medium text-form-muted">Department / Organization</p>
            <p className="text-sm text-form-ink">{requisition.department}</p>
          </div>
        )}

        {requisition.contactNumber && (
          <div className="border-b border-form-rule pb-1.5">
            <p className="text-xs font-medium text-form-muted">Contact</p>
            <p className="text-sm text-form-ink">{requisition.contactNumber}</p>
          </div>
        )}

        <div className="border-b border-form-rule pb-1.5">
          <p className="text-xs font-medium text-form-muted">Date Range</p>
          <p className="text-sm text-form-ink">
            {formatDateRange(requisition.startDate, requisition.endDate)}
          </p>
        </div>

        <div className="border-b border-form-rule pb-1.5">
          <p className="text-xs font-medium text-form-muted">Schedule Type</p>
          <p className="text-sm text-form-ink">{requisition.scheduleType}</p>
        </div>

        <div className="sm:col-span-2 border-b border-form-rule pb-1.5">
          <p className="text-xs font-medium text-form-muted">Purpose</p>
          <p className="text-sm text-form-ink">{requisition.purpose}</p>
        </div>

        {requisition.supportingDocumentUrl && (
          <div className="sm:col-span-2 border-b border-form-rule pb-1.5">
            <p className="text-xs font-medium text-form-muted">Supporting Document</p>
            <SupportingDocumentLink
              url={requisition.supportingDocumentUrl}
              name={requisition.supportingDocumentName}
            />
          </div>
        )}

        <p className="text-xs text-form-muted sm:col-span-2">
          Submitted: {new Date(requisition.createdAt).toLocaleString()}
        </p>
      </div>
    </div>
  );
}
