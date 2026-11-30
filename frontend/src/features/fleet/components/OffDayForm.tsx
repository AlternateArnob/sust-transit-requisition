import { useState } from "react";

import useVehicles from "@/features/fleet/hooks/useVehicles";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import { guardConflict, type GuardConflict } from "@/shared/api/guardConflict";
import GuardConflictNotice from "@/shared/ui/GuardConflictNotice";
import type { OffDayInput } from "@/shared/api/offDays";

import { WEEKDAYS, type OffDayType, type Weekday } from "@/types";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { FULL_WIDTH_INPUT_CLASS, FULL_WIDTH_SELECT_CLASS } from "@/shared/ui/formStyles";

interface OffDayFormProps {
  /** Rejects with the server's error (an allocation falls on that day, duplicate off-day, ...). */
  onSubmit: (input: OffDayInput) => Promise<unknown>;
  onCancel: () => void;
}

interface FormErrors {
  vehicleId?: string;
  date?: string;
  weekday?: string;
}

export default function OffDayForm({ onSubmit, onCancel }: OffDayFormProps) {
  const { vehicles } = useVehicles();

  const [vehicleId, setVehicleId] = useState("");
  const [type, setType] = useState<OffDayType>("One-time");
  const [date, setDate] = useState("");
  const [weekday, setWeekday] = useState<Weekday>(WEEKDAYS[0]);
  const [reason, setReason] = useState("");

  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitConflict, setSubmitConflict] = useState<GuardConflict | null>(null);

  function changeType(next: OffDayType) {
    setType(next);
    setErrors({});
    setSubmitError("");
    setSubmitConflict(null);
  }

  function validate(): boolean {
    const newErrors: FormErrors = {};

    if (!vehicleId) {
      newErrors.vehicleId = "Vehicle is required.";
    }

    if (type === "One-time" && !date) {
      newErrors.date = "Date is required.";
    }

    if (type === "Recurring" && !weekday) {
      newErrors.weekday = "Weekday is required.";
    }

    setErrors(newErrors);

    return Object.keys(newErrors).length === 0;
  }

  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSubmitError("");
    setSubmitConflict(null);

    if (!validate()) {
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        vehicleId,
        type,
        ...(type === "One-time" ? { date } : { weekday }),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
    } catch (error) {
      setSubmitConflict(guardConflict(error));
      setSubmitError(Object.values(fieldErrors(error))[0] ?? errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Vehicle */}
      <div>
        <label htmlFor="offDayVehicle" className="mb-1.5 block text-sm font-medium text-text">
          Vehicle
        </label>

        <select
          id="offDayVehicle"
          value={vehicleId}
          onChange={(event) => setVehicleId(event.target.value)}
          className={FULL_WIDTH_SELECT_CLASS}
        >
          <option value="">Select a vehicle</option>

          {vehicles.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id}>
              {vehicle.registrationNumber} — {vehicle.category}
            </option>
          ))}
        </select>

        {errors.vehicleId && <p className="mt-1 text-xs text-error">{errors.vehicleId}</p>}
      </div>

      {/* Type */}
      <div>
        <label className="mb-2 block text-sm font-medium text-text">Off-Day Type</label>

        <div className="flex gap-5">
          <label className="flex items-center gap-2 text-sm text-text">
            <input
              type="radio"
              name="offDayType"
              checked={type === "One-time"}
              onChange={() => changeType("One-time")}
            />
            One-time (specific date)
          </label>

          <label className="flex items-center gap-2 text-sm text-text">
            <input
              type="radio"
              name="offDayType"
              checked={type === "Recurring"}
              onChange={() => changeType("Recurring")}
            />
            Recurring (weekday)
          </label>
        </div>
      </div>

      {/* Date or Weekday */}
      {type === "One-time" ? (
        <div>
          <label htmlFor="offDayDate" className="mb-1.5 block text-sm font-medium text-text">
            Date
          </label>

          <input
            id="offDayDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className={FULL_WIDTH_INPUT_CLASS}
          />

          {errors.date && <p className="mt-1 text-xs text-error">{errors.date}</p>}
        </div>
      ) : (
        <div>
          <label htmlFor="offDayWeekday" className="mb-1.5 block text-sm font-medium text-text">
            Weekday
          </label>

          <select
            id="offDayWeekday"
            value={weekday}
            onChange={(event) => setWeekday(event.target.value as Weekday)}
            className={FULL_WIDTH_SELECT_CLASS}
          >
            {WEEKDAYS.map((day) => (
              <option key={day} value={day}>
                {day}
              </option>
            ))}
          </select>

          {errors.weekday && <p className="mt-1 text-xs text-error">{errors.weekday}</p>}
        </div>
      )}

      {/* Reason */}
      <div>
        <label htmlFor="offDayReason" className="mb-1.5 block text-sm font-medium text-text">
          Reason (optional)
        </label>

        <input
          id="offDayReason"
          type="text"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. Route duty, servicing"
          className="h-10 w-full rounded-md border border-border px-3 text-sm text-text outline-none placeholder:text-text-muted focus:border-secondary focus:ring-1 focus:ring-secondary"
        />
      </div>

      {/* Submit Error */}
      {submitConflict ? (
        <GuardConflictNotice conflict={submitConflict} />
      ) : (
        submitError && (
          <div className="rounded-md border border-error/30 bg-error-bg/50 px-3 py-2">
            <p className="text-sm text-error">{submitError}</p>
          </div>
        )
      )}

      {/* Buttons */}
      <div className="flex justify-end gap-3 border-t border-border pt-4">
        <button type="button" onClick={onCancel} className={buttonClass("secondary")}>
          Cancel
        </button>

        <button type="submit" disabled={busy} className={buttonClass("primary")}>
          {busy ? "Saving…" : "Mark Off-Day"}
        </button>
      </div>
    </form>
  );
}
