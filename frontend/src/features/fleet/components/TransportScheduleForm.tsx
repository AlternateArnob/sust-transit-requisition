import { useState } from "react";

import useTransportSchedule from "@/features/fleet/hooks/useTransportSchedule";
import useVehicles from "@/features/fleet/hooks/useVehicles";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import { type GuardConflict, guardConflict } from "@/shared/api/guardConflict";
import Button from "@/shared/ui/Button";
import GuardConflictNotice from "@/shared/ui/GuardConflictNotice";
import Input from "@/shared/ui/Input";
import Select from "@/shared/ui/Select";
import type { StudentTransportSchedule, StudentTransportVehicle, Weekday } from "@/types";
import { WEEKDAYS } from "@/types";

interface TransportScheduleFormProps {
  route?: StudentTransportVehicle;
  /** Rejects with the server's error (an allocation starts before the vehicle is free, ...). */
  onSubmit: (vehicleId: string, schedule: StudentTransportSchedule) => Promise<unknown>;
  onCancel: () => void;
}

interface FormErrors {
  vehicleId?: string;
  days?: string;
  freeAfterTime?: string;
}

/*
 * Returns the unique non-empty time used by the schedule, or "" when
 * the schedule mixes times across days. Used to seed the shared
 * time picker when editing an existing entry.
 */
function singleTime(schedule: StudentTransportSchedule): string {
  const values = Object.values(schedule).filter((v) => Boolean(v));

  if (values.length === 0) {
    return "";
  }

  return values.every((v) => v === values[0]) ? (values[0] ?? "") : "";
}

export default function TransportScheduleForm({
  route,
  onSubmit,
  onCancel,
}: TransportScheduleFormProps) {
  const isEditing = Boolean(route);

  const { vehicles } = useVehicles();
  const { schedules } = useTransportSchedule();

  const initialDays: Record<Weekday, boolean> = {
    Sun: Boolean(route?.schedule.Sun),
    Mon: Boolean(route?.schedule.Mon),
    Tue: Boolean(route?.schedule.Tue),
    Wed: Boolean(route?.schedule.Wed),
    Thu: Boolean(route?.schedule.Thu),
    Fri: Boolean(route?.schedule.Fri),
    Sat: Boolean(route?.schedule.Sat),
  };

  const [vehicleId, setVehicleId] = useState(route?.vehicleId ?? "");
  const [days, setDays] = useState<Record<Weekday, boolean>>(initialDays);
  const [freeAfterTime, setFreeAfterTime] = useState(singleTime(route?.schedule ?? {}));

  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitConflict, setSubmitConflict] = useState<GuardConflict | null>(null);

  function toggleDay(day: Weekday, value: boolean) {
    setDays((current) => ({ ...current, [day]: value }));
  }

  function validate(): boolean {
    const newErrors: FormErrors = {};

    if (!vehicleId) {
      newErrors.vehicleId = "Vehicle is required.";
    }

    const hasDay = WEEKDAYS.some((day) => days[day]);

    if (!hasDay) {
      newErrors.days = "Select at least one weekday.";
    }

    if (hasDay && !freeAfterTime) {
      newErrors.freeAfterTime = "Free After time is required.";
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

    const duplicate = schedules.find(
      (entry) => entry.vehicleId === vehicleId && entry.id !== route?.id,
    );

    if (duplicate) {
      setSubmitError(
        "This vehicle already has a student transport schedule. Edit that entry instead.",
      );
      return;
    }

    const schedule: StudentTransportSchedule = {};

    for (const day of WEEKDAYS) {
      if (days[day]) {
        schedule[day] = freeAfterTime;
      }
    }

    setBusy(true);
    try {
      await onSubmit(vehicleId, schedule);
    } catch (error) {
      setSubmitConflict(guardConflict(error));
      setSubmitError(Object.values(fieldErrors(error))[0] ?? errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label htmlFor="vehicleId" className="mb-1.5 block text-sm font-medium text-text">
          Vehicle
        </label>

        <Select
          id="vehicleId"
          value={vehicleId}
          onChange={(event) => setVehicleId(event.target.value)}
        >
          <option value="">Select a vehicle</option>

          {vehicles.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id}>
              {vehicle.registrationNumber} — {vehicle.category}
            </option>
          ))}
        </Select>

        {errors.vehicleId && <p className="mt-1 text-xs text-error">{errors.vehicleId}</p>}
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-text">Scheduled Days</label>

        <p className="mb-2 text-xs text-text-muted">
          Select the weekdays the vehicle follows the student transport schedule. The same Free
          After time will apply to every selected day.
        </p>

        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {WEEKDAYS.map((day) => {
            const checked = days[day];

            return (
              <label
                key={day}
                className={`flex cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition ${
                  checked
                    ? "border-primary bg-primary text-white"
                    : "border-border bg-white text-secondary hover:bg-surface"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => toggleDay(day, event.target.checked)}
                  className="sr-only"
                />
                {day}
              </label>
            );
          })}
        </div>

        {errors.days && <p className="mt-1 text-xs text-error">{errors.days}</p>}
      </div>

      <div>
        <label htmlFor="freeAfterTime" className="mb-1.5 block text-sm font-medium text-text">
          Free After
        </label>

        <Input
          className="max-w-[200px]"
          id="freeAfterTime"
          type="time"
          value={freeAfterTime}
          onChange={(event) => setFreeAfterTime(event.target.value)}
        />

        <p className="mt-1 text-xs text-text-muted">
          Vehicle is unavailable for requisition before this time on every selected weekday.
        </p>

        {errors.freeAfterTime && <p className="mt-1 text-xs text-error">{errors.freeAfterTime}</p>}
      </div>

      {submitConflict ? (
        <GuardConflictNotice conflict={submitConflict} />
      ) : (
        submitError && (
          <div className="rounded-md border border-error/30 bg-error-bg/50 px-3 py-2">
            <p className="text-sm text-error">{submitError}</p>
          </div>
        )
      )}

      <div className="flex justify-end gap-3 border-t border-border pt-4">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>

        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : isEditing ? "Save Changes" : "Add Vehicle"}
        </Button>
      </div>
    </form>
  );
}
