import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import RecommenderActions from "@/features/requisitions/components/recommender/RecommenderActions";
import ApplicationView from "@/features/requisitions/components/view/ApplicationView";
import {
  useRecommenderActions,
  useRecommenderRequisition,
} from "@/features/requisitions/hooks/useRecommender";
import { errorMessage } from "@/shared/api/client";
import Card from "@/shared/ui/Card";
import PageTitle from "@/shared/ui/PageTitle";
import { ApplicationStatusBadge } from "@/shared/ui/StatusBadge";
import { formatDateTime } from "@/shared/utils/date";
import { isDepartmentHead } from "@/shared/utils/permissions";
import type { RejectionReason } from "@/types";

export default function RecommenderRequisitionDetailPage() {
  const { currentUser } = useAuth();
  const { requisitionId } = useParams<{ requisitionId: string }>();
  const { requisition, isLoading } = useRecommenderRequisition(requisitionId);
  const actions = useRecommenderActions();
  const navigate = useNavigate();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!currentUser || !isDepartmentHead(currentUser.role)) {
    return <Navigate to={PATHS.login} replace />;
  }

  if (!requisition) {
    return isLoading ? (
      <p className="text-sm text-text-muted">Loading requisition…</p>
    ) : (
      <div className="rounded-md border border-error-bg bg-error-bg/50 px-4 py-3 text-sm text-error">
        <p className="font-medium">Requisition not found.</p>
        <Link
          to={PATHS.recommender}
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
      navigate(PATHS.recommender);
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

  return (
    <div className="space-y-6">
      <div>
        <Link to={PATHS.recommender} className="text-xs font-medium text-primary hover:underline">
          ← Back to requests
        </Link>
        <div className="mt-2">
          <PageTitle
            title={`Requisition ${requisition.id}`}
            subtitle={`Submitted by ${requisition.requesterName} on ${formatDateTime(requisition.createdAt)}`}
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

      <ApplicationView
        requisition={requisition}
        viewer="recommender"
        formTitle="Requisition for Recommendation"
      />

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
