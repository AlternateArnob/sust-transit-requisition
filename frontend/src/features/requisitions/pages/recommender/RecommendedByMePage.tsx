import { Eye } from "lucide-react";
import { Link, Navigate } from "react-router-dom";

import { PATHS, pathTo } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import { useRecommenderHistory } from "@/features/requisitions/hooks/useRecommender";
import { formatDateRange } from "@/features/requisitions/utils/requisitionUtils";
import { errorMessage } from "@/shared/api/client";
import DataTable from "@/shared/ui/DataTable";
import PageTitle from "@/shared/ui/PageTitle";
import { ApplicationStatusBadge } from "@/shared/ui/StatusBadge";
import { formatDate } from "@/shared/utils/date";
import { isDepartmentHead } from "@/shared/utils/permissions";
import type { Requisition } from "@/types";

/**
 * "Recommended by me" — the Department Head's history of requisitions
 * they have cleared, with their optional message and where each one
 * stands now in the Transport Office (`/recommender/history`).
 */
export default function RecommendedByMePage() {
  const { currentUser } = useAuth();
  const { history, isLoading, error } = useRecommenderHistory();

  if (!currentUser || !isDepartmentHead(currentUser.role)) {
    return <Navigate to={PATHS.login} replace />;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to={PATHS.recommender} className="text-xs font-medium text-secondary hover:underline">
          ← Back to requests
        </Link>
        <div className="mt-2">
          <PageTitle
            title="Recommended by me"
            subtitle="Requisitions you have recommended to the Transport Office."
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-error">
          {errorMessage(error)}
        </p>
      ) : null}

      <DataTable<Requisition>
        rowKey={(row) => row.id}
        emptyTitle={isLoading ? "Loading…" : "You haven't recommended any requisitions yet"}
        emptyDescription="Requisitions you recommend will be listed here with their current status."
        columns={[
          { header: "Requester", render: (row) => row.requesterName },
          {
            header: "Department / Office",
            render: (row) => row.department ?? "—",
          },
          {
            header: "Date",
            render: (row) => formatDateRange(row.startDate, row.endDate),
          },
          {
            header: "Recommended on",
            render: (row) => formatDate(row.recommendedAt),
          },
          {
            header: "Your message",
            render: (row) => row.recommenderMessage ?? "—",
          },
          {
            header: "Status",
            render: (row) => <ApplicationStatusBadge status={row.status} />,
          },
          {
            header: "Action",
            align: "right",
            render: (row) => (
              <Link
                to={pathTo.recommenderRequisition(row.id)}
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                <Eye aria-hidden="true" className="h-4 w-4" />
                View
              </Link>
            ),
          },
        ]}
        rows={history}
      />
    </div>
  );
}
