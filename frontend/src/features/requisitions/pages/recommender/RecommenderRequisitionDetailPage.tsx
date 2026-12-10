import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import RecommenderActions from "@/features/requisitions/components/recommender/RecommenderActions";
import ApplicationView from "@/features/requisitions/components/view/ApplicationView";
import ViewNotice from "@/features/requisitions/components/view/ViewNotice";
import {
  useRecommenderActions,
  useRecommenderRequisition,
} from "@/features/requisitions/hooks/useRecommender";
import { errorMessage } from "@/shared/api/client";
import { ERROR_BANNER_CLASS } from "@/shared/ui/formStyles";
import PageTitle from "@/shared/ui/PageTitle";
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
          />
        </div>
      </div>

      <ApplicationView
        requisition={requisition}
        viewer="recommender"
        notices={
          requisition.recommenderMessage ? (
            <ViewNotice tone="info" title="Your message to the Transport Office">
              {requisition.recommenderMessage}
            </ViewNotice>
          ) : null
        }
        actions={
          <div className="space-y-3">
            {actionError ? (
              <p role="alert" className={ERROR_BANNER_CLASS}>
                {actionError}
              </p>
            ) : null}
            <RecommenderActions
              status={requisition.status}
              recommenderName={recommenderName}
              isSubmitting={isSubmitting}
              onRecommend={handleRecommend}
              onReject={handleReject}
              onSendBack={handleSendBack}
            />
          </div>
        }
      />
    </div>
  );
}
