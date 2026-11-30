import { useState } from "react";

import useAuth from "@/features/auth/hooks/useAuth";
import {
  useAdminRequisition,
  useAdminRequisitionActions,
  useAdminRequisitions,
} from "@/features/requisitions/hooks/useAdminRequisitions";
import { useSlipActions } from "@/features/slips/hooks/useSlips";
import useLegacyUsers from "@/features/users/hooks/useLegacyUsers";

import Modal from "@/shared/ui/Modal";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { errorMessage } from "@/shared/api/client";
import type { AdminTab } from "@/shared/api/adminRequisitions";
import type { RequisitionDetailMode } from "@/features/requisitions/components/TripCard";
import RequisitionDetail from "@/features/requisitions/components/RequisitionDetail";
import RequisitionsTable from "@/features/requisitions/components/RequisitionsTable";

import {
  isInTransportInChargeQueue,
  isInTransportAdministratorQueue,
} from "@/features/requisitions/utils/requisitionUtils";
import {
  canMarkTripCompleted,
  canRecordMileage,
  isTransportInCharge,
  isTransportAdministrator,
} from "@/shared/utils/permissions";

import type { Requisition, RequisitionType } from "@/types";
import { REQUISITION_TYPES } from "@/types";
import PageTitle from "@/shared/ui/PageTitle";

type TypeFilter = RequisitionType | "All";

const PAGE_SIZE = 20;

const TABS: [AdminTab, string][] = [
  ["queue", "Queue"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
  ["all", "All"],
];

export default function RequisitionsPage() {
  const { currentUser } = useAuth();
  const { findById: findUserById } = useLegacyUsers();
  const actions = useAdminRequisitionActions();
  const slips = useSlipActions();

  const [tab, setTab] = useState<AdminTab>("queue");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("All");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // The server picks the rows: the queue tab is scoped to the signed-in role, and drafts never appear.
  const list = useAdminRequisitions({
    tab,
    type: tab === "queue" && typeFilter !== "All" ? typeFilter : undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const detail = useAdminRequisition(selectedId);
  // The open requisition is read apart from the list, so it stays open when an action moves it
  // out of the tab (for example after it is forwarded).
  const selected: Requisition | undefined =
    detail.requisition ?? list.requisitions.find((requisition) => requisition.id === selectedId);

  /**
   * A requisition renders in an actionable mode only for the role whose stage it is in right now —
   * everyone else (including the "other" admin role looking at an out-of-turn item, and Super
   * Admin) gets a read-only view. The server refuses anything else anyway.
   */
  function modeFor(requisition: Requisition): RequisitionDetailMode {
    if (isTransportInCharge(currentUser?.role) && isInTransportInChargeQueue(requisition)) {
      return "transportInCharge";
    }
    if (
      isTransportAdministrator(currentUser?.role) &&
      isInTransportAdministratorQueue(requisition)
    ) {
      return "transportAdministrator";
    }
    return "viewOnly";
  }

  const selectedMode = selected ? modeFor(selected) : "viewOnly";

  function changeTab(next: AdminTab) {
    setTab(next);
    setPage(1);
  }

  function changeType(next: TypeFilter) {
    setTypeFilter(next);
    setPage(1);
  }

  // --- Slips -----------------------------------------------------------------------------------
  // The server decides who may do what and answers with the data the PDF is drawn from. The
  // Administrator generates (and regenerates) a duty slip whatever stage the requisition is in; the
  // In-Charge downloads a copy of the current one, which is not recorded.

  const role = currentUser?.role;

  async function handleGenerateConfirmationSlip() {
    if (selected) await slips.downloadConfirmationSlip(selected.id);
  }

  async function handleGenerateDutySlip(driverId: string) {
    if (selected) await slips.generateDutySlip(selected.id, driverId);
  }

  async function handleDownloadDriverSlip(driverId: string) {
    if (selected) await slips.downloadDriverSlip(selected.id, driverId);
  }

  const total = list.meta?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageTitle
        title="Requisitions"
        subtitle={
          <>
            {isTransportInCharge(currentUser?.role) &&
              "Assign vehicles to incoming requisitions and forward them for approval"}
            {isTransportAdministrator(currentUser?.role) &&
              "Review forwarded requisitions and approve or reject each trip"}
            {!isTransportInCharge(currentUser?.role) &&
              !isTransportAdministrator(currentUser?.role) &&
              "Oversight view of the transport requisition pipeline"}
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 border-b border-border">
          {TABS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => changeTab(value)}
              className={`px-4 py-2 text-sm font-medium ${
                tab === value
                  ? "border-b-2 border-primary text-primary"
                  : "text-text-muted hover:text-text"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "queue" && (
          <label className="flex items-center gap-2 text-sm text-text-muted">
            Type
            <select
              value={typeFilter}
              onChange={(event) => changeType(event.target.value as TypeFilter)}
              className="h-9 rounded-md border border-border bg-white px-2 text-sm text-text outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
            >
              <option value="All">All Types</option>
              {REQUISITION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {list.error && (
        <p role="alert" className="text-sm text-error">
          {errorMessage(list.error)}
        </p>
      )}

      {list.isLoading ? (
        <p className="text-sm text-text-muted">Loading requisitions…</p>
      ) : (
        <RequisitionsTable requisitions={list.requisitions} onView={setSelectedId} />
      )}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-end gap-3 text-sm text-text-muted">
          <span>
            Page {page} of {pageCount} · {total} requisitions
          </span>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className={buttonClass("secondary", "sm")}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => setPage(page + 1)}
            className={buttonClass("secondary", "sm")}
          >
            Next
          </button>
        </div>
      )}

      {selectedId && (
        <Modal
          title={selected ? `Requisition — ${selected.requesterName}` : "Requisition"}
          onClose={() => setSelectedId(null)}
          wide
        >
          {selected ? (
            <RequisitionDetail
              requisition={selected}
              requester={findUserById(selected.requesterId)}
              mode={selectedMode}
              onAssignVehicle={actions.assignVehicle}
              onRemoveVehicleAssignment={actions.removeAllocation}
              onForwardToAdministrator={() => actions.forward(selected.id)}
              onSendBackToApplicant={(note) => actions.sendBackToApplicant(selected.id, note)}
              canDownloadDriverSlip={isTransportInCharge(role)}
              canGenerateSlips={isTransportAdministrator(role)}
              onApproveTrip={actions.approveTrip}
              onRejectTrip={actions.rejectTrip}
              onResetTripDecision={actions.resetTripDecision}
              onSendBackToTransportInCharge={(remarks) =>
                actions.sendBackToInCharge(selected.id, remarks)
              }
              onGenerateConfirmationSlip={handleGenerateConfirmationSlip}
              onGenerateDutySlip={handleGenerateDutySlip}
              onDownloadDriverSlip={handleDownloadDriverSlip}
              {...(canMarkTripCompleted(role) ? { onCompleteTrip: actions.completeTrip } : {})}
              {...(canRecordMileage(role) ? { onRecordMileage: actions.recordMileage } : {})}
              mileageEntries={detail.requisition?.mileageEntries ?? []}
            />
          ) : detail.error ? (
            <p role="alert" className="text-sm text-error">
              {errorMessage(detail.error)}
            </p>
          ) : (
            <p className="text-sm text-text-muted">Loading…</p>
          )}
        </Modal>
      )}
    </div>
  );
}
