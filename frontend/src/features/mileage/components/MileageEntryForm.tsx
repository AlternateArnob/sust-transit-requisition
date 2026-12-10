import { Gauge } from "lucide-react";
import { useState } from "react";

import Button from "@/shared/ui/Button";
import Input from "@/shared/ui/Input";
import Select from "@/shared/ui/Select";
import { isPositiveNumber } from "@/shared/utils/validators";
import type { Trip } from "@/types";

interface MileageEntryFormProps {
  /**
   * Every trip on this requisition still awaiting a recorded distance.
   * Almost always a single trip under the new single-journey form, but a
   * legacy multi-trip Club/Official requisition can have several — hence
   * the trip selector below.
   */
  trips: Trip[];
  onSubmit: (tripId: string, distanceKm: number) => void;
  onCancel: () => void;
  /** The server's refusal of the last submit (for example "already recorded"), shown as it is. */
  error?: string | null | undefined;
  isSaving?: boolean | undefined;
}

export default function MileageEntryForm({
  trips,
  onSubmit,
  onCancel,
  error: serverError,
  isSaving = false,
}: MileageEntryFormProps) {
  const [selectedTripId, setSelectedTripId] = useState(trips[0]?.id ?? "");
  const [distanceKm, setDistanceKm] = useState("");
  const [error, setError] = useState("");

  const selectedTrip = trips.find((trip) => trip.id === selectedTripId) ?? trips[0];

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedTrip) {
      setError("Select a trip to record mileage for.");
      return;
    }

    if (!isPositiveNumber(distanceKm)) {
      setError("Enter a distance greater than 0.");
      return;
    }

    setError("");
    onSubmit(selectedTrip.id, Number(distanceKm));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {trips.length > 1 && (
        <div>
          <label htmlFor="mileageTrip" className="mb-1.5 block text-sm font-medium text-text">
            Trip
          </label>

          <Select
            id="mileageTrip"
            value={selectedTripId}
            onChange={(event) => setSelectedTripId(event.target.value)}
          >
            {trips.map((trip) => (
              <option key={trip.id} value={trip.id}>
                {trip.date} · {trip.startTime}–{trip.endTime} · {trip.route}
              </option>
            ))}
          </Select>
        </div>
      )}

      {selectedTrip && (
        <div className="rounded-md border border-border bg-surface p-3 text-sm text-text">
          <p className="font-medium">
            {selectedTrip.date} · {selectedTrip.startTime}–{selectedTrip.endTime}
          </p>

          <p className="mt-1 text-text-muted">{selectedTrip.route}</p>
        </div>
      )}

      <div>
        <label htmlFor="distanceKm" className="mb-1.5 block text-sm font-medium text-text">
          Total Distance Travelled (km)
        </label>

        <Input
          id="distanceKm"
          type="number"
          min="0"
          step="0.01"
          value={distanceKm}
          onChange={(event) => setDistanceKm(event.target.value)}
        />

        {error && <p className="mt-1 text-xs text-error">{error}</p>}
      </div>

      {serverError && (
        <p role="alert" className="text-sm text-error">
          {serverError}
        </p>
      )}

      <p className="text-xs text-text-muted">
        Billing rate is calculated separately by the Accounts Department — only distance is recorded
        here.
      </p>

      <div className="flex justify-end gap-3 border-t border-border pt-4">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>

        <Button icon={Gauge} type="submit" disabled={isSaving}>
          Record Mileage
        </Button>
      </div>
    </form>
  );
}
