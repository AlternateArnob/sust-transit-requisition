import {
  ApplicationStatusBadge,
  AwaitingAuthorityBadge,
  RequisitionTypeBadge,
} from "@/shared/ui/StatusBadge";
import {
  formatDateRange,
  getTripStatusCounts,
} from "@/features/requisitions/utils/requisitionUtils";
import type { Requisition } from "@/types";
import { TABLE_CARD_CLASS, TABLE_HEAD_CLASS } from "@/shared/ui/formStyles";

interface RequisitionsTableProps {
  requisitions: Requisition[];
  onView: (requisitionId: string) => void;
}

export default function RequisitionsTable({ requisitions, onView }: RequisitionsTableProps) {
  return (
    <div className={TABLE_CARD_CLASS}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className={TABLE_HEAD_CLASS}>
            <tr>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Requester</th>
              <th className="px-4 py-3 font-semibold">Purpose</th>
              <th className="px-4 py-3 font-semibold">Date Range</th>
              <th className="px-4 py-3 font-semibold">Trips</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {requisitions.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center">
                  <p className="font-medium text-text">No requisitions found</p>
                  <p className="mt-1 text-sm text-text-muted">Nothing here yet.</p>
                </td>
              </tr>
            ) : (
              requisitions.map((requisition, index) => {
                const counts = getTripStatusCounts(requisition.trips);

                return (
                  <tr
                    key={requisition.id}
                    className={`border-t border-border ${index % 2 === 1 ? "bg-surface" : "bg-white"}`}
                  >
                    <td className="px-4 py-3">
                      <RequisitionTypeBadge type={requisition.requisitionType} />
                    </td>
                    <td className="px-4 py-3 font-medium text-text">{requisition.requesterName}</td>
                    <td
                      className="max-w-xs truncate px-4 py-3 text-text-muted"
                      title={requisition.purpose}
                    >
                      {requisition.purpose}
                    </td>
                    <td className="px-4 py-3 text-text-muted">
                      {formatDateRange(requisition.startDate, requisition.endDate)}
                    </td>
                    <td className="px-4 py-3 text-text-muted">
                      {requisition.trips.length}
                      {counts.approved + counts.rejected > 0 && (
                        <span className="ml-1 text-xs text-form-placeholder">
                          ({counts.approved} approved, {counts.rejected} rejected)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <ApplicationStatusBadge status={requisition.status} />
                        <AwaitingAuthorityBadge requisition={requisition} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onView(requisition.id)}
                        className="text-sm font-medium text-secondary hover:underline"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
