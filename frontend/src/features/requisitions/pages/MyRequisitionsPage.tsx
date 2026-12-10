import { Eye, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";

import ApplicantHeader from "@/app/layout/ApplicantHeader";
import { PATHS, pathTo } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import ApplicantRequisitionDetail from "@/features/requisitions/components/ApplicantRequisitionDetail";
import useMyRequisitions from "@/features/requisitions/hooks/useMyRequisitions";
import { formatDateRange } from "@/features/requisitions/utils/requisitionUtils";
import { downloadConfirmationSlip } from "@/features/slips/utils/pdf/downloadSlips";
import { errorMessage } from "@/shared/api/client";
import Button from "@/shared/ui/Button";
import DataTable from "@/shared/ui/DataTable";
import Modal from "@/shared/ui/Modal";
import PageTitle from "@/shared/ui/PageTitle";
import { ApplicationStatusBadge } from "@/shared/ui/StatusBadge";
import useConfirm from "@/shared/ui/useConfirm";

/**
 * Applicant-facing "My Requisitions" page (spec §6, Post-Approval).
 *
 * Lists the signed-in applicant's own requisitions, as the server returns them (`/requisitions/mine`),
 * and lets them open each one in a read-only detail view. Drafts can be continued or deleted.
 * The Download Confirmation Slip button appears once the Transport
 * Administrator has approved at least one trip (there is no separate
 * "Final Approved" sign-off step) — everything else
 * (approve/reject/allocate) stays admin/recommender-only and is
 * intentionally not reachable here.
 */
export default function MyRequisitionsPage() {
  const { currentUser } = useAuth();
  const { requisitions: myRequisitions, isLoading, error, deleteDraft } = useMyRequisitions();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | undefined>();
  const { confirm, confirmDialog } = useConfirm();

  // A notification's "requisition" link deep-links here as
  // /my-requisitions?open=<id> instead of an admin route. Once the list
  // has loaded, open that requisition's detail modal automatically, then
  // drop the query param so refreshing/closing doesn't reopen it.
  //
  // The "open" id is applied while rendering (React's documented way to
  // adjust state from changing inputs) rather than inside an effect;
  // `handledOpenId` stops it re-applying before the param is removed.
  const openParam = searchParams.get("open");
  const [handledOpenId, setHandledOpenId] = useState<string | null>(null);
  if (
    openParam &&
    openParam !== handledOpenId &&
    myRequisitions.some((requisition) => requisition.id === openParam)
  ) {
    setHandledOpenId(openParam);
    setSelectedId(openParam);
  } else if (!openParam && handledOpenId) {
    setHandledOpenId(null);
  }

  useEffect(() => {
    if (openParam && openParam === handledOpenId) {
      const next = new URLSearchParams(searchParams);
      next.delete("open");
      setSearchParams(next, { replace: true });
    }
  }, [openParam, handledOpenId, searchParams, setSearchParams]);

  if (!currentUser) {
    return <Navigate to={PATHS.login} replace />;
  }

  const selected = myRequisitions.find((requisition) => requisition.id === selectedId);

  async function handleDownloadConfirmationSlip() {
    if (!selected) return;
    setActionError(undefined);
    try {
      // The server builds the slip from the current data and records the download.
      await downloadConfirmationSlip(selected.id);
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
  }

  async function handleDeleteDraft(id: string) {
    const confirmed = await confirm({
      title: "Delete draft",
      message: `Delete draft ${id}? This cannot be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!confirmed) return;
    setActionError(undefined);
    try {
      await deleteDraft(id);
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
  }

  return (
    <div className="min-h-screen bg-surface">
      <ApplicantHeader active="my-requisitions" title="My Requisitions" />

      <main className="mx-auto max-w-4xl px-4 py-10">
        <div className="mb-6">
          <PageTitle
            title="Your requisitions"
            subtitle="Track the status of every vehicle requisition you've submitted, and download the confirmation slip once the Transport Administrator approves."
          />
        </div>

        {error ? (
          <p role="alert" className="mb-4 text-sm text-error">
            {errorMessage(error)}
          </p>
        ) : null}
        {actionError ? (
          <p role="alert" className="mb-4 text-sm text-error">
            {actionError}
          </p>
        ) : null}

        <DataTable
          rowKey={(requisition) => requisition.id}
          rows={myRequisitions}
          emptyTitle={isLoading ? "Loading your requisitions…" : "No requisitions yet"}
          emptyDescription="Use New Requisition in the top bar to submit your first one."
          columns={[
            {
              header: "Application No.",
              render: (requisition) => (
                <span className="font-medium text-text">{requisition.id}</span>
              ),
            },
            {
              header: "Purpose",
              render: (requisition) => (
                <span className="block max-w-xs truncate" title={requisition.purpose}>
                  {requisition.purpose || "—"}
                </span>
              ),
            },
            {
              header: "Date",
              render: (requisition) =>
                requisition.startDate
                  ? formatDateRange(requisition.startDate, requisition.endDate)
                  : "—",
            },
            {
              header: "Status",
              render: (requisition) => <ApplicationStatusBadge status={requisition.status} />,
            },
            {
              header: "Actions",
              align: "right",
              render: (requisition) => (
                <div className="flex justify-end gap-4">
                  {requisition.status === "Information Requested" ? (
                    <Button
                      icon={Pencil}
                      variant="link"
                      onClick={() => navigate(pathTo.resubmitRequisition(requisition.id))}
                    >
                      Edit and Resubmit
                    </Button>
                  ) : null}
                  {requisition.status === "Draft" ? (
                    <>
                      <Button
                        icon={Pencil}
                        variant="link"
                        onClick={() => navigate(pathTo.continueDraft(requisition.id))}
                      >
                        Continue
                      </Button>
                      <Button
                        icon={Trash2}
                        variant="linkDanger"
                        onClick={() => void handleDeleteDraft(requisition.id)}
                      >
                        Delete
                      </Button>
                    </>
                  ) : null}
                  <Button icon={Eye} variant="link" onClick={() => setSelectedId(requisition.id)}>
                    View
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </main>

      {selected && (
        <Modal title={`Requisition — ${selected.id}`} onClose={() => setSelectedId(null)} wide>
          <ApplicantRequisitionDetail
            requisition={selected}
            requester={currentUser}
            onDownloadConfirmationSlip={() => void handleDownloadConfirmationSlip()}
            onEditAndResubmit={() => navigate(pathTo.resubmitRequisition(selected.id))}
          />
        </Modal>
      )}

      {confirmDialog}
    </div>
  );
}
