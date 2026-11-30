import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import useAuth from "@/features/auth/hooks/useAuth";
import {
  useRecommenderActions,
  useRecommenderRequisition,
} from "@/features/requisitions/hooks/useRecommender";
import { errorMessage } from "@/shared/api/client";

import RecommenderActions from "@/features/requisitions/components/recommender/RecommenderActions";
import Card, { SectionHeading } from "@/shared/ui/Card";
import PageTitle from "@/shared/ui/PageTitle";
import { ApplicationStatusBadge, TripStatusBadge } from "@/shared/ui/StatusBadge";

import {
  formatDateRange,
  getTripStatusCounts,
} from "@/features/requisitions/utils/requisitionUtils";

import type { RejectionReason } from "@/types";

export default function RecommenderRequisitionDetailPage() {
  const { currentUser } = useAuth();
  const { requisitionId } = useParams<{ requisitionId: string }>();
  const { requisition, isLoading } = useRecommenderRequisition(requisitionId);
  const actions = useRecommenderActions();
  const navigate = useNavigate();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!currentUser || currentUser.role !== "DepartmentHead") {
    return <Navigate to="/login" replace />;
  }

  if (!requisition) {
    return isLoading ? (
      <p className="text-sm text-text-muted">Loading requisition…</p>
    ) : (
      <div className="rounded-md border border-error-bg bg-error-bg/50 px-4 py-3 text-sm text-error">
        <p className="font-medium">Requisition not found.</p>
        <Link
          to="/admin/recommender"
          className="mt-2 inline-block text-xs font-medium text-secondary hover:underline"
        >
          ← Back to requests
        </Link>
      </div>
    );
  }

  const recommenderName = currentUser.fullName?.trim() || currentUser.email || "Department Head";

  /**
   * Runs one action. The server decides everything (scope, state, who is notified); a refusal is
   * shown as it was worded, and a success returns to the inbox.
   */
  async function run(action: () => Promise<unknown>) {
    setIsSubmitting(true);
    setActionError(null);
    try {
      await action();
      navigate("/admin/recommender");
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleRecommend = (message: string) =>
    run(() => actions.recommend({ id: requisition.id, message }));
  const handleReject = (reason: RejectionReason, remarks: string) =>
    run(() => actions.reject({ id: requisition.id, reason, remarks }));
  const handleSendBack = (remarks: string) =>
    run(() => actions.sendBack({ id: requisition.id, remarks }));

  const counts = getTripStatusCounts(requisition.trips);

  return (
    <div className="space-y-6">
      <div>
        <Link to="/admin/recommender" className="text-xs font-medium text-primary hover:underline">
          ← Back to requests
        </Link>
        <div className="mt-2">
          <PageTitle
            title={`Requisition ${requisition.id}`}
            subtitle={`Submitted by ${requisition.requesterName} on ${new Date(
              requisition.createdAt,
            ).toLocaleString()}`}
            actions={
              <Card className="px-4 py-2.5 text-xs text-text-muted">
                <p>
                  Status: <ApplicationStatusBadge status={requisition.status} />
                </p>
              </Card>
            }
          />
        </div>
      </div>

      {requisition.recommenderMessage ? (
        <Card className="px-4 py-3 text-sm text-text">
          <p className="text-xs font-medium uppercase tracking-wide text-text-muted">
            Your message to the Transport Office
          </p>
          <p className="mt-1">{requisition.recommenderMessage}</p>
        </Card>
      ) : null}

      {actionError && (
        <div className="rounded-md border border-error-bg bg-error-bg/50 px-4 py-3 text-sm text-error">
          {actionError}
        </div>
      )}

      <Card>
        <SectionHeading>Journey summary</SectionHeading>
        <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-text-muted">Type</dt>
            <dd className="mt-1 text-text">{requisition.requisitionType}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-text-muted">Department / Office</dt>
            <dd className="mt-1 text-text">{requisition.department ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-text-muted">Date range</dt>
            <dd className="mt-1 text-text">
              {formatDateRange(requisition.startDate, requisition.endDate)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-text-muted">Trips</dt>
            <dd className="mt-1 text-text">
              {counts.pending} pending · {counts.approved} approved · {counts.rejected} rejected
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs uppercase tracking-wide text-text-muted">Purpose</dt>
            <dd className="mt-1 text-text">{requisition.purpose}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <SectionHeading>Trips</SectionHeading>
        <ul className="mt-4 space-y-3">
          {requisition.trips.map((trip, index) => (
            <li key={trip.id} className="rounded-md border border-border p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-text">
                  Trip {index + 1} · {trip.route}
                </p>
                <TripStatusBadge status={trip.status} />
              </div>
              <p className="mt-1 text-xs text-text-muted">
                {trip.date} · {trip.startTime}–{trip.endTime}
              </p>
              {trip.rejectionRemarks && (
                <p className="mt-2 text-xs text-error">
                  Previous recommender note: {trip.rejectionRemarks}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <RecommenderActions
        status={requisition.status}
        recommenderName={recommenderName}
        isSubmitting={isSubmitting}
        onRecommend={handleRecommend}
        onReject={handleReject}
        onSendBack={handleSendBack}
      />
    </div>
  );
}
