import type { ReactNode } from "react";

import { TripStatusBadge } from "@/shared/ui/StatusBadge";
import { formatDate } from "@/shared/utils/date";
import type { Trip } from "@/types";

interface TripSummaryProps {
  trip: Trip;
  index: number;
  /** Whether this viewer may see the vehicle and driver (a head may not). */
  showAllocation: boolean;
  /** Rendered under the trip: a role's buttons, a form, a status line. */
  children?: ReactNode;
}

/**
 * One trip of a requisition, drawn the same way for every role: when, the vehicle category and
 * route, the stops, the passengers, the decision and (when allowed) the vehicle and driver. A role
 * that acts on trips passes its buttons as children; the trip itself never looks different.
 */
export default function TripSummary({ trip, index, showAllocation, children }: TripSummaryProps) {
  const { allocation } = trip;
  const rejected = trip.status === "Rejected";

  return (
    <div className="rounded-lg border border-form-rule bg-white p-4" data-view="trip">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-form-ink">
            Trip {index + 1} · {formatDate(trip.date)} · {trip.startTime}–{trip.endTime}
          </p>
          <p className="mt-1 text-sm text-form-muted">
            {trip.vehicleCategory} · {trip.route}
          </p>

          {trip.stoppageSequence && trip.stoppageSequence.length > 0 ? (
            <p className="mt-1 text-xs text-form-muted">{trip.stoppageSequence.join(" → ")}</p>
          ) : null}

          {trip.passengerGroups && trip.passengerGroups.length > 0 ? (
            <p className="mt-1 text-xs text-form-muted">
              Passengers: {trip.passengerGroups.join(", ")}
            </p>
          ) : null}

          {rejected ? (
            <p className="mt-2 text-xs font-medium text-error">
              Rejected — {trip.rejectionReason}
              {trip.rejectionRemarks ? `: ${trip.rejectionRemarks}` : ""}
            </p>
          ) : trip.rejectionRemarks ? (
            <p className="mt-2 text-xs text-error">Earlier note: {trip.rejectionRemarks}</p>
          ) : null}

          {showAllocation && allocation ? (
            <p
              className={`mt-2 text-xs font-medium ${
                rejected ? "text-form-muted line-through" : "text-success"
              }`}
            >
              Vehicle: {allocation.vehicleRegistrationNumber} ({allocation.vehicleCategory})
              {allocation.driverName
                ? ` · Driver: ${allocation.driverName}`
                : " · No driver assigned"}
            </p>
          ) : null}
        </div>

        <TripStatusBadge status={trip.status} />
      </div>

      {children}
    </div>
  );
}
