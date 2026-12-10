import { useMemo } from "react";
import { Navigate } from "react-router-dom";

import ApplicantHeader from "@/app/layout/ApplicantHeader";
import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import useMyMileage from "@/features/mileage/hooks/useMyMileage";
import { errorMessage } from "@/shared/api/client";
import Card from "@/shared/ui/Card";
import DataTable from "@/shared/ui/DataTable";
import PageTitle from "@/shared/ui/PageTitle";

/**
 * Applicant-facing mileage log (spec §7).
 *
 * Since the driver never logs into the system, the Transport Office records the actual distance
 * travelled after each trip. This page shows that distance back to the applicant, as the server
 * lists it for their own eligible requisitions (Teacher and Officer personal-use only), with a
 * running total across their history.
 */
export default function MyMileagePage() {
  const { currentUser } = useAuth();
  const { requisitions, isLoading, error } = useMyMileage();

  const entries = useMemo(
    () =>
      requisitions
        .flatMap((requisition) =>
          requisition.entries.map((entry) => ({
            requisitionId: requisition.requisitionId,
            purpose: requisition.purpose,
            ...entry,
          })),
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [requisitions],
  );

  if (!currentUser) {
    return <Navigate to={PATHS.login} replace />;
  }

  // Two decimals are stored, so the sum is rounded back to two to hide floating-point noise.
  const totalKm = Math.round(entries.reduce((sum, entry) => sum + entry.distanceKm, 0) * 100) / 100;

  return (
    <div className="min-h-screen bg-surface">
      <ApplicantHeader active="my-mileage" title="My Mileage" />

      <main className="mx-auto max-w-4xl px-4 py-10">
        <div className="mb-6">
          <PageTitle
            title="Your personal trip mileage"
            subtitle="The Transport Office records the distance travelled after each personal-use trip. This page tracks the total across your history."
          />
        </div>

        {error ? (
          <p role="alert" className="mb-4 text-sm text-error">
            {errorMessage(error)}
          </p>
        ) : null}

        <Card className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Total kilometres travelled
          </p>
          <p className="mt-2 text-3xl font-semibold text-text">{totalKm.toLocaleString()} km</p>
          <p className="mt-1 text-xs text-text-muted">
            Across {entries.length} recorded personal trip{entries.length === 1 ? "" : "s"}
          </p>
        </Card>

        <DataTable
          rowKey={(entry) => entry.tripId}
          rows={entries}
          emptyTitle={isLoading ? "Loading your mileage…" : "No mileage recorded yet"}
          emptyDescription="This fills in once the Transport Office records the distance for one of your personal-use trips."
          columns={[
            { header: "Date", render: (entry) => entry.date },
            {
              header: "Application No.",
              render: (entry) => <span className="font-medium">{entry.requisitionId}</span>,
            },
            {
              header: "Purpose",
              render: (entry) => (
                <span className="block max-w-xs truncate" title={entry.purpose}>
                  {entry.purpose || "—"}
                </span>
              ),
            },
            {
              header: "Distance",
              align: "right",
              render: (entry) => <span className="font-medium">{entry.distanceKm} km</span>,
            },
          ]}
        />
      </main>
    </div>
  );
}
