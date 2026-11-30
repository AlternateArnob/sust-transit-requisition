import { errorMessage } from "@/shared/api/client";
import type { GuardConflict } from "@/shared/api/guardConflict";
import GuardConflictNotice from "@/shared/ui/GuardConflictNotice";
import { useVehicleOptions } from "@/features/requisitions/hooks/useAdminRequisitions";
import type { Trip } from "@/types";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { EMPTY_STATE_CLASS } from "@/shared/ui/formStyles";

interface AllocationPickerProps {
  trip: Trip;
  /** A refusal from the last attempt (e.g. the vehicle was taken in the meantime). */
  error?: string | null;
  /** The same refusal when it was an allocation guard: its blockers are shown with it. */
  conflict?: GuardConflict | null;
  isSaving?: boolean;
  onSelect: (vehicleId: string) => void;
  onCancel: () => void;
}

/**
 * Every vehicle with the server's verdict for this trip: eligible ones can be selected, the others
 * show their blockers, and warnings (such as a different category) are shown but do not block. The
 * server checks again when the vehicle is assigned.
 */
export default function AllocationPicker({
  trip,
  error,
  conflict = null,
  isSaving = false,
  onSelect,
  onCancel,
}: AllocationPickerProps) {
  const { options, isLoading, error: loadError } = useVehicleOptions(trip.id);
  const currentVehicleId = trip.allocation?.vehicleId;

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-border bg-surface p-3 text-sm text-text">
        <p className="font-medium">
          {trip.date} · {trip.startTime}–{trip.endTime} · {trip.vehicleCategory}
        </p>

        <p className="mt-1 text-text-muted">{trip.route}</p>
      </div>

      {conflict ? (
        <GuardConflictNotice conflict={conflict} />
      ) : (
        error && (
          <p
            role="alert"
            className="rounded-md border border-error/30 bg-error-bg p-3 text-sm text-error"
          >
            {error}
          </p>
        )
      )}

      <div className="max-h-96 space-y-2 overflow-y-auto">
        {isLoading && <p className={EMPTY_STATE_CLASS}>Checking vehicles…</p>}

        {loadError && (
          <p role="alert" className="text-sm text-error">
            {errorMessage(loadError)}
          </p>
        )}

        {!isLoading && !loadError && options.length === 0 && (
          <p className={EMPTY_STATE_CLASS}>No vehicles found.</p>
        )}

        {options.map(({ vehicle, eligible, blockers, warnings }) => (
          <div
            key={vehicle.id}
            className={`rounded-md border px-4 py-3 ${
              eligible ? "border-border bg-white" : "border-border bg-surface opacity-60"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-text">
                  {vehicle.registrationNumber} — {vehicle.category}
                  {vehicle.id === currentVehicleId && (
                    <span className="ml-2 text-xs font-normal text-text-muted">(current)</span>
                  )}
                </p>

                <p className="text-xs text-text-muted">
                  Driver: {vehicle.permanentDriver?.name ?? "None"}
                </p>
              </div>

              <button
                type="button"
                disabled={!eligible || isSaving}
                onClick={() => onSelect(vehicle.id)}
                className={`h-8 shrink-0 rounded-md px-3 text-xs font-medium ${
                  eligible && !isSaving
                    ? "bg-primary text-white hover:bg-secondary"
                    : "cursor-not-allowed bg-border text-text-muted"
                }`}
              >
                Select
              </button>
            </div>

            {blockers.length > 0 && (
              <ul className="mt-2 space-y-0.5">
                {blockers.map((blocker) => (
                  <li key={blocker} className="text-xs text-error">
                    ✕ {blocker}
                  </li>
                ))}
              </ul>
            )}

            {warnings.length > 0 && (
              <ul className="mt-2 space-y-0.5">
                {warnings.map((warning) => (
                  <li key={warning} className="text-xs text-warning">
                    ⚠ {warning}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      <div className="flex justify-end border-t border-border pt-4">
        <button type="button" onClick={onCancel} className={buttonClass("secondary")}>
          Cancel
        </button>
      </div>
    </div>
  );
}
