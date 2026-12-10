import { Bus, Check, CircleCheckBig, Gauge, RotateCcw, X } from "lucide-react";

import Button from "@/shared/ui/Button";
import { TripStatusBadge } from "@/shared/ui/StatusBadge";
import type { Trip } from "@/types";

export type RequisitionDetailMode = "transportInCharge" | "transportAdministrator" | "viewOnly";

interface TripCardProps {
  trip: Trip;
  index: number;
  mode: RequisitionDetailMode;
  isRejecting: boolean;
  onAssignVehicle: () => void;
  onRemoveVehicle: () => void;
  onApprove: () => void;
  onStartReject: () => void;
  /** Transport Office: marks an Approved trip Completed. No button without it. */
  onComplete?: () => void;
  /** Transport Office: opens the mileage form for a Completed trip that has none. */
  onRecordMileage?: () => void;
  /** The distance already recorded for this trip, when there is one. */
  recordedMileageKm?: number | undefined;
  onResetDecision: () => void;
  /** Rendered at the bottom of the card, e.g. the reject form. */
  children?: React.ReactNode;
}

export default function TripCard({
  trip,
  index,
  mode,
  isRejecting,
  onAssignVehicle,
  onRemoveVehicle,
  onApprove,
  onStartReject,
  onComplete,
  onRecordMileage,
  recordedMileageKm,
  onResetDecision,
  children,
}: TripCardProps) {
  // The vehicle and driver are part of the trip: the API embeds them.
  const allocation = trip.allocation;

  return (
    <div className="rounded-lg border border-form-rule bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-form-ink">
            Trip {index + 1} · {trip.date} · {trip.startTime}–{trip.endTime}
          </p>

          <p className="mt-1 text-sm text-form-muted">
            {trip.vehicleCategory} · {trip.route}
          </p>

          {trip.stoppageSequence && trip.stoppageSequence.length > 0 && (
            <p className="mt-1 text-xs text-form-muted">{trip.stoppageSequence.join(" → ")}</p>
          )}

          {trip.passengerGroups && trip.passengerGroups.length > 0 && (
            <p className="mt-1 text-xs text-form-muted">
              Passengers: {trip.passengerGroups.join(", ")}
            </p>
          )}

          {trip.status === "Rejected" && (
            <p className="mt-2 text-xs font-medium text-error">
              Rejected — {trip.rejectionReason}
              {trip.rejectionRemarks ? `: ${trip.rejectionRemarks}` : ""}
            </p>
          )}

          {allocation && (
            <p
              className={`mt-2 text-xs font-medium ${
                trip.status === "Rejected" ? "text-form-muted line-through" : "text-success"
              }`}
            >
              Vehicle assigned — {allocation.vehicleRegistrationNumber} (
              {allocation.vehicleCategory})
              {allocation.driverName ? ` · Driver: ${allocation.driverName}` : " · No driver"}
            </p>
          )}

          {!allocation && trip.status === "Pending" && mode === "transportAdministrator" && (
            <p className="mt-2 text-xs font-medium text-warning">
              No vehicle on file — this trip shouldn't have reached this queue without one. Send the
              application back to Transport In-Charge.
            </p>
          )}
        </div>

        <TripStatusBadge status={trip.status} />
      </div>

      {/* Transport In Charge — assign / change / remove vehicle */}
      {mode === "transportInCharge" && trip.status === "Pending" && (
        <div className="mt-3 flex gap-3">
          <Button icon={Bus} size="sm" onClick={() => onAssignVehicle()}>
            {allocation ? "Change Vehicle" : "Assign Vehicle"}
          </Button>

          {allocation && (
            <Button icon={X} variant="danger" size="sm" onClick={() => onRemoveVehicle()}>
              Remove
            </Button>
          )}
        </div>
      )}

      {/* Transport Administrator — approve / reject using the
                    vehicle already on file */}
      {mode === "transportAdministrator" && trip.status === "Pending" && !isRejecting && (
        <div className="mt-3 flex gap-3">
          <Button
            icon={Check}
            variant="success"
            size="sm"
            onClick={() => onApprove()}
            disabled={!allocation}
          >
            Approve
          </Button>

          <Button icon={X} variant="danger" size="sm" onClick={() => onStartReject()}>
            Reject
          </Button>
        </div>
      )}

      {/* Transport Office — mark an approved trip Completed once it has happened (FRD §22),
          independent of approve/reject and of mileage. A role decision, not a queue stage. */}
      {trip.status === "Approved" && (onComplete || mode === "transportAdministrator") && (
        <div className="mt-3 flex items-center gap-3">
          {onComplete && (
            <Button icon={CircleCheckBig} size="sm" onClick={onComplete}>
              Mark Completed
            </Button>
          )}

          {mode === "transportAdministrator" && (
            <Button icon={RotateCcw} variant="link" size="sm" onClick={() => onResetDecision()}>
              Undo decision
            </Button>
          )}
        </div>
      )}

      {/* Mileage (FRD §23): one entry per completed trip of an eligible requisition. */}
      {trip.status === "Completed" && recordedMileageKm !== undefined && (
        <p className="mt-2 text-xs font-medium text-success">
          Mileage recorded — {recordedMileageKm} km
        </p>
      )}

      {trip.status === "Completed" && recordedMileageKm === undefined && onRecordMileage && (
        <div className="mt-3">
          <Button icon={Gauge} size="sm" onClick={onRecordMileage}>
            Record Mileage
          </Button>
        </div>
      )}

      {mode === "transportAdministrator" && trip.status === "Rejected" && (
        <div className="mt-3">
          <Button icon={RotateCcw} variant="link" size="sm" onClick={() => onResetDecision()}>
            Undo decision
          </Button>
        </div>
      )}

      {children}
    </div>
  );
}
