import { Link, Navigate } from "react-router-dom";

import ApplicantHeader from "@/app/layout/ApplicantHeader";
import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import { useApplicantDashboard } from "@/features/dashboard/hooks/useDashboard";
import { formatDateRange } from "@/features/requisitions/utils/requisitionUtils";
import { buttonClass } from "@/shared/ui/buttonStyles";
import Card from "@/shared/ui/Card";
import PageTitle from "@/shared/ui/PageTitle";
import StatCard from "@/shared/ui/StatCard";
import { ApplicationStatusBadge } from "@/shared/ui/StatusBadge";
import { formatLongDate } from "@/shared/utils/date";

/**
 * The applicant's landing page after login,
 * replacing the old behavior of dropping straight onto the requisition
 * form. Matches the admin side's DashboardPage.tsx in spirit (stat cards
 * + a recent-activity panel) but scoped to just this applicant's own
 * requisitions (same `requesterId` filter MyRequisitionsPage.tsx uses)
 * and without any of the Transport Office-only concerns (vehicles,
 * drivers) that page also covers.
 */
/** The dashboard body, without the page frame: a Department Head sees it inside the admin layout. */
export function ApplicantDashboardContent() {
  const { currentUser } = useAuth();
  const { dashboard } = useApplicantDashboard();

  if (!currentUser) {
    return <Navigate to={PATHS.login} replace />;
  }

  // Every number and the recent list come from the server (own requisitions only).
  const tripCounts = dashboard?.tripCounts;
  const draftCount = dashboard?.byStatus.Draft ?? 0;
  const recent = dashboard?.recent ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageTitle
        title={`Welcome${currentUser.fullName ? `, ${currentUser.fullName}` : ""}`}
        subtitle={`An overview of your transport requisitions — ${formatLongDate()}`}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Requisitions"
          value={dashboard?.total ?? 0}
          href={PATHS.myRequisitions}
        />
        <StatCard
          label="Pending Trips"
          value={tripCounts?.Pending ?? 0}
          href={PATHS.myRequisitions}
          accent="warning"
        />
        <StatCard
          label="Approved Trips"
          value={tripCounts?.Approved ?? 0}
          href={PATHS.myRequisitions}
          accent="success"
        />
        <StatCard
          label="Rejected Trips"
          value={tripCounts?.Rejected ?? 0}
          href={PATHS.myRequisitions}
          accent={(tripCounts?.Rejected ?? 0) > 0 ? "error" : "default"}
        />
      </div>

      {draftCount > 0 ? (
        <div className="rounded-md border border-border bg-white px-4 py-3 text-sm text-text">
          You have {draftCount} draft{draftCount === 1 ? "" : "s"} waiting to be submitted.{" "}
          <Link to={PATHS.myRequisitions} className="font-medium text-primary hover:underline">
            Finish {draftCount === 1 ? "it" : "them"}
          </Link>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Link to={PATHS.apply} className={buttonClass("primary")}>
          + New Requisition
        </Link>
        <Link to={PATHS.myRequisitions} className={buttonClass("secondary")}>
          View My Requisitions
        </Link>
      </div>

      <Card flush>
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <p className="text-sm font-medium text-text">Recent Requisitions</p>

          <Link
            to={PATHS.myRequisitions}
            className="text-xs font-medium text-secondary hover:underline"
          >
            View all
          </Link>
        </div>

        <div className="divide-y divide-border">
          {recent.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-text-muted">
              No requisitions yet.{" "}
              <Link to={PATHS.apply} className="font-medium text-secondary hover:underline">
                Submit your first requisition
              </Link>
            </p>
          ) : (
            recent.map((requisition) => (
              <div
                key={requisition.id}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text" title={requisition.purpose}>
                    {requisition.purpose || "—"}
                  </p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {formatDateRange(requisition.startDate, requisition.endDate)}
                  </p>
                </div>
                <ApplicationStatusBadge status={requisition.status} />
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

export default function ApplicantDashboardPage() {
  return (
    <div className="min-h-screen bg-surface">
      <ApplicantHeader active="dashboard" />

      <main className="px-4 py-10">
        <ApplicantDashboardContent />
      </main>
    </div>
  );
}
