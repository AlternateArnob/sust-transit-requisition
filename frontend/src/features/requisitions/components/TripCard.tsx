import type { Trip } from "@/types";
import { TripStatusBadge } from "@/shared/ui/StatusBadge";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { SMALL_ACTION_BUTTON_CLASS } from "@/shared/ui/formStyles";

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
          <button
            type="button"
            onClick={() => onAssignVehicle()}
            className={SMALL_ACTION_BUTTON_CLASS}
          >
            {allocation ? "Change Vehicle" : "Assign Vehicle"}
          </button>

          {allocation && (
            <button
              type="button"
              onClick={() => onRemoveVehicle()}
              className={buttonClass("danger", "sm")}
            >
              Remove
            </button>
          )}
        </div>
      )}

      {/* Transport Administrator — approve / reject using the
                    vehicle already on file */}
      {mode === "transportAdministrator" && trip.status === "Pending" && !isRejecting && (
        <div className="mt-3 flex gap-3">
          <button
            type="button"
            onClick={() => onApprove()}
            disabled={!allocation}
            className={buttonClass("success", "sm")}
          >
            Approve
          </button>

          <button
            type="button"
            onClick={() => onStartReject()}
            className={buttonClass("danger", "sm")}
          >
            Reject
          </button>
        </div>
      )}

      {/* Transport Office — mark an approved trip Completed once it has happened (FRD §22),
          independent of approve/reject and of mileage. A role decision, not a queue stage. */}
      {trip.status === "Approved" && (onComplete || mode === "transportAdministrator") && (
        <div className="mt-3 flex items-center gap-3">
          {onComplete && (
            <button type="button" onClick={onComplete} className={SMALL_ACTION_BUTTON_CLASS}>
              Mark Completed
            </button>
          )}

          {mode === "transportAdministrator" && (
            <button
              type="button"
              onClick={() => onResetDecision()}
              className="text-xs font-medium text-secondary hover:underline"
            >
              Undo decision
            </button>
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
          <button type="button" onClick={onRecordMileage} className={SMALL_ACTION_BUTTON_CLASS}>
            Record Mileage
          </button>
        </div>
      )}

      {mode === "transportAdministrator" && trip.status === "Rejected" && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => onResetDecision()}
            className="text-xs font-medium text-secondary hover:underline"
          >
            Undo decision
          </button>
        </div>
      )}

      {children}
    </div>
  );
}
