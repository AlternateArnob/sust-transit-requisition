import { ChevronLeft, ChevronRight, Gauge } from "lucide-react";
import { useState } from "react";

import {
  PAGE_SIZE,
  useAwaitingMileage,
  useRecordedMileage,
} from "@/features/mileage/hooks/useStaffMileage";
import { errorMessage } from "@/shared/api/client";
import type { MileageTrip } from "@/shared/api/mileage";
import Button from "@/shared/ui/Button";
import DataTable from "@/shared/ui/DataTable";
import { ERROR_BANNER_CLASS } from "@/shared/ui/formStyles";
import Input from "@/shared/ui/Input";
import PageTitle from "@/shared/ui/PageTitle";
import { isPositiveNumber } from "@/shared/utils/validators";

type Tab = "awaiting" | "recorded";

/**
 * Mileage (Transport In-Charge): the personal trips of teachers and staff/officers that still need
 * a distance, and the distances already recorded. A trip whose scheduled time has ended is listed
 * by itself; saving its distance also completes it.
 */
export default function MileagePage() {
  const [tab, setTab] = useState<Tab>("awaiting");
  const [page, setPage] = useState(1);
  const awaiting = useAwaitingMileage(tab === "awaiting" ? page : 1);
  const recorded = useRecordedMileage(tab === "recorded" ? page : 1);
  const total = tab === "awaiting" ? awaiting.total : recorded.total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const error = tab === "awaiting" ? awaiting.error : recorded.error;

  function show(next: Tab) {
    setTab(next);
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Mileage"
        subtitle="Record the distance of each finished personal trip. A trip whose scheduled time has ended appears here by itself; saving its distance also completes it."
      />

      <div className="flex gap-2" role="tablist">
        {(["awaiting", "recorded"] as const).map((key) => (
          <Button
            key={key}
            role="tab"
            aria-selected={tab === key}
            variant={tab === key ? "primary" : "secondary"}
            size="sm"
            onClick={() => show(key)}
          >
            {key === "awaiting" ? `Awaiting mileage (${awaiting.total})` : "Recorded"}
          </Button>
        ))}
      </div>

      {error ? (
        <p role="alert" className={ERROR_BANNER_CLASS}>
          {errorMessage(error)}
        </p>
      ) : null}

      {tab === "awaiting" ? (
        <DataTable
          rowKey={(trip) => trip.tripId}
          rows={awaiting.trips}
          emptyTitle={awaiting.isLoading ? "Loading…" : "Nothing is waiting for mileage"}
          emptyDescription="Finished personal trips of teachers and staff/officers appear here."
          columns={[
            { header: "Date", render: (trip) => `${trip.date} ${trip.startTime}–${trip.endTime}` },
            {
              header: "Application",
              render: (trip) => (
                <span>
                  <span className="font-medium">{trip.requisitionId}</span>
                  <span className="block text-xs text-text-muted">{trip.requesterName}</span>
                </span>
              ),
            },
            { header: "Route", render: (trip) => trip.route },
            {
              header: "Vehicle",
              render: (trip) => (
                <span>
                  {trip.vehicle.registrationNumber}
                  {trip.driverName ? (
                    <span className="block text-xs text-text-muted">{trip.driverName}</span>
                  ) : null}
                </span>
              ),
            },
            {
              header: "Distance",
              align: "right",
              render: (trip) => <RecordCell trip={trip} onSave={awaiting.save} />,
            },
          ]}
        />
      ) : (
        <DataTable
          rowKey={(entry) => entry.id}
          rows={recorded.entries}
          emptyTitle={recorded.isLoading ? "Loading…" : "No mileage recorded yet"}
          columns={[
            { header: "Date", render: (entry) => entry.date },
            {
              header: "Application",
              render: (entry) => (
                <span>
                  <span className="font-medium">{entry.requisitionId}</span>
                  <span className="block text-xs text-text-muted">{entry.requesterName}</span>
                </span>
              ),
            },
            { header: "Route", render: (entry) => entry.route },
            { header: "Vehicle", render: (entry) => entry.vehicle.registrationNumber },
            {
              header: "Distance",
              align: "right",
              render: (entry) => <span className="font-medium">{entry.distanceKm} km</span>,
            },
          ]}
        />
      )}

      {pages > 1 ? (
        <div className="flex items-center justify-end gap-3 text-sm text-text-muted">
          <Button
            icon={ChevronLeft}
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span>
            Page {page} of {pages}
          </span>
          <Button
            iconEnd={ChevronRight}
            variant="secondary"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The distance box of one row: opens in place, shows the server's refusal as it is. */
function RecordCell({
  trip,
  onSave,
}: {
  trip: MileageTrip;
  onSave: (tripId: string, distanceKm: number) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [distance, setDistance] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!isPositiveNumber(distance)) {
      setError("Enter a distance greater than 0.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(trip.tripId, Number(distance));
    } catch (caught) {
      setError(errorMessage(caught));
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <Button icon={Gauge} size="sm" onClick={() => setOpen(true)}>
        {trip.tripStatus === "Approved" ? "Record and complete" : "Record mileage"}
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Input
          className="w-28"
          type="number"
          step="0.01"
          min="0"
          aria-label={`Distance in km for ${trip.requisitionId}`}
          value={distance}
          onChange={(event) => setDistance(event.target.value)}
          autoFocus
        />
        <span className="text-xs text-text-muted">km</span>
        <Button type="submit" size="sm" disabled={saving}>
          Save
        </Button>
        <Button variant="secondary" size="sm" disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {error ? (
        <span role="alert" className="text-xs text-error">
          {error}
        </span>
      ) : null}
    </form>
  );
}
