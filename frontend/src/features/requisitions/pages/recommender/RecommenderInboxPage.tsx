import { History } from "lucide-react";
import { Link, Navigate } from "react-router-dom";

import { PATHS, pathTo } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import { useRecommenderInbox } from "@/features/requisitions/hooks/useRecommender";
import {
  formatDateRange,
  getTripStatusCounts,
} from "@/features/requisitions/utils/requisitionUtils";
import { errorMessage } from "@/shared/api/client";
import Card from "@/shared/ui/Card";
import DataTable from "@/shared/ui/DataTable";
import PageTitle from "@/shared/ui/PageTitle";
import { isDepartmentHead } from "@/shared/utils/permissions";
import type { Requisition } from "@/types";

/** Requisitions waiting for this Department Head. The server lists only the ones in scope. */
export default function RecommenderInboxPage() {
  const { currentUser } = useAuth();
  const { inbox, isLoading, error } = useRecommenderInbox();

  // Only DepartmentHeads are routed here; double-check.
  if (!currentUser || !isDepartmentHead(currentUser.role)) {
    return <Navigate to={PATHS.login} replace />;
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Requests"
        subtitle="Review official requisitions awaiting your recommendation."
        actions={
          <Card className="px-4 py-2.5 text-xs text-text-muted">
            <Link
              to={PATHS.recommenderHistory}
              className="mb-1 inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <History aria-hidden="true" className="h-3.5 w-3.5" />
              View requisitions I recommended
            </Link>
            <p>
              <span className="font-semibold text-text">{inbox.length}</span> pending
            </p>
            <p className="mt-1">
              Scoped to department:{" "}
              <span className="font-medium text-text">
                {currentUser.headOfDepartment || currentUser.headOfOffice || "—"}
              </span>
            </p>
          </Card>
        }
      />

      {error ? (
        <p role="alert" className="text-sm text-error">
          {errorMessage(error)}
        </p>
      ) : null}

      <DataTable<Requisition>
        rowKey={(row) => row.id}
        emptyTitle={
          isLoading ? "Loading requests…" : "No requisitions awaiting your recommendation"
        }
        emptyDescription="When applicants submit official requisitions from your department, they'll show up here."
        columns={[
          { header: "Type", render: (row) => row.requisitionType },
          { header: "Requester", render: (row) => row.requesterName },
          { header: "Department / Office", render: (row) => row.department ?? "—" },
          {
            header: "Date range",
            render: (row) => formatDateRange(row.startDate, row.endDate),
          },
          {
            header: "Trips",
            render: (row) => {
              const counts = getTripStatusCounts(row.trips);
              return `${counts.pending} pending · ${counts.approved} approved · ${counts.rejected} rejected`;
            },
          },
          {
            header: "Action",
            align: "right",
            render: (row) => (
              <Link
                to={pathTo.recommenderRequisition(row.id)}
                className="text-sm font-medium text-secondary hover:underline"
              >
                Review →
              </Link>
            ),
          },
        ]}
        rows={inbox}
      />
    </div>
  );
}
