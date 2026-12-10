import { Bus, UserRound } from "lucide-react";
import { useState } from "react";

import useDrivers from "@/features/fleet/hooks/useDrivers";
import useScheduleLookup from "@/features/fleet/hooks/useScheduleLookup";
import useVehicles from "@/features/fleet/hooks/useVehicles";
import { formatTimeDisplay } from "@/features/fleet/utils/scheduleUtils";
import Button from "@/shared/ui/Button";
import Card from "@/shared/ui/Card";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import FormField from "@/shared/ui/FormField";
import { EMPTY_STATE_CLASS } from "@/shared/ui/formStyles";
import Input from "@/shared/ui/Input";
import PageTitle from "@/shared/ui/PageTitle";
import Select from "@/shared/ui/Select";
import Spinner from "@/shared/ui/Spinner";
import { formatDate, todayInDhaka } from "@/shared/utils/date";

type LookupMode = "vehicle" | "driver";

export default function SchedulePage() {
  const { vehicles } = useVehicles();
  const { drivers } = useDrivers();

  const [mode, setMode] = useState<LookupMode>("vehicle");
  const [selectedVehicleId, setSelectedVehicleId] = useState("");
  const [selectedDriverId, setSelectedDriverId] = useState("");
  const [date, setDate] = useState(todayInDhaka);

  const activeDrivers = drivers.filter((member) => member.status === "Active");

  const selectedDriver = activeDrivers.find((member) => member.id === selectedDriverId);

  const targetVehicleId =
    mode === "vehicle" ? selectedVehicleId : selectedDriver?.permanentVehicleId;

  const targetVehicle = vehicles.find((vehicle) => vehicle.id === targetVehicleId);

  // The server works out the off-day, the student-transport hour and the trips of that date.
  const lookup = useScheduleLookup(date);
  const weekday = lookup.data?.weekday;
  const row = lookup.data?.data.find((item) => item.vehicleId === targetVehicleId);

  const offDay = row?.offDayInfo;
  const studentTransportTime = row?.studentTransportFreeAfter;

  const assignedDriver = targetVehicle?.permanentDriverId
    ? drivers.find((member) => member.id === targetVehicle.permanentDriverId)
    : undefined;

  const dayAllocations = [...(row?.allocations ?? [])].sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageTitle
        title="Schedule Lookup"
        subtitle="Check a vehicle's or driver's commitments on a specific date"
      />

      <Card>
        <div className="mb-4 flex gap-2" role="group" aria-label="Look up by">
          <Button
            icon={Bus}
            size="sm"
            variant={mode === "vehicle" ? "primary" : "secondary"}
            aria-pressed={mode === "vehicle"}
            onClick={() => setMode("vehicle")}
          >
            By Vehicle
          </Button>
          <Button
            icon={UserRound}
            size="sm"
            variant={mode === "driver" ? "primary" : "secondary"}
            aria-pressed={mode === "driver"}
            onClick={() => setMode("driver")}
          >
            By Driver
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {mode === "vehicle" ? (
            <FormField label="Vehicle">
              <Select
                value={selectedVehicleId}
                onChange={(event) => setSelectedVehicleId(event.target.value)}
                placeholder="Select a vehicle"
                options={vehicles.map((vehicle) => ({
                  value: vehicle.id,
                  label: `${vehicle.registrationNumber} — ${vehicle.category}`,
                }))}
              />
            </FormField>
          ) : (
            <FormField label="Driver">
              <Select
                value={selectedDriverId}
                onChange={(event) => setSelectedDriverId(event.target.value)}
                placeholder="Select a driver"
                options={activeDrivers.map((member) => ({
                  value: member.id,
                  label: `${member.name} — ${member.designation}`,
                }))}
              />
            </FormField>
          )}

          <FormField label="Date">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </FormField>
        </div>
      </Card>

      <ErrorBanner error={lookup.error} />

      {/* Empty state: driver picked but no vehicle assigned */}
      {mode === "driver" && selectedDriver && !selectedDriver.permanentVehicleId && (
        <div className="rounded-lg border border-border bg-white p-8 text-center shadow-sm">
          <p className="font-medium text-text">
            {selectedDriver.name} has no permanently assigned vehicle
          </p>

          <p className="mt-1 text-sm text-text-muted">
            Assign a vehicle to this driver from Vehicle Management to see their schedule.
          </p>
        </div>
      )}

      {/* Empty state: nothing selected yet */}
      {!targetVehicleId && !(mode === "driver" && selectedDriver) && (
        <div className="rounded-lg border border-border bg-white p-8 text-center shadow-sm">
          <p className="font-medium text-text">Nothing selected yet</p>

          <p className="mt-1 text-sm text-text-muted">
            Choose a {mode === "vehicle" ? "vehicle" : "driver"} and a date to view their schedule.
          </p>
        </div>
      )}

      {/* Results */}
      {targetVehicle && date && (
        <div className="rounded-lg border border-border bg-white shadow-sm">
          {/* Summary bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <p className="font-medium text-text">
                {targetVehicle.registrationNumber} — {targetVehicle.category}
              </p>

              <p className="mt-0.5 text-sm text-text-muted">
                {formatDate(date)}
                {weekday ? ` (${weekday})` : ""}
                {assignedDriver
                  ? ` · Driver: ${assignedDriver.name}`
                  : " · No permanent driver assigned"}
              </p>
            </div>

            <span
              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                targetVehicle.operationalStatus === "Active"
                  ? "bg-success-bg text-success"
                  : "bg-warning-bg text-warning"
              }`}
            >
              {targetVehicle.operationalStatus}
            </span>
          </div>

          {lookup.isLoading ? (
            <div className="flex justify-center p-8">
              <Spinner label="Checking the schedule…" />
            </div>
          ) : (
            <div className="space-y-4 p-5">
              {/* Under Maintenance / Out-of-Service warning */}
              {targetVehicle.operationalStatus !== "Active" && (
                <div className="rounded-md border border-form-warn-border bg-form-warn-bg px-4 py-3">
                  <p className="text-sm font-medium text-warning">
                    This vehicle is {targetVehicle.operationalStatus} and is not eligible for
                    requisition allocation.
                  </p>
                </div>
              )}

              {/* Off-day warning */}
              {offDay && (
                <div className="rounded-md border border-error/30 bg-error-bg/50 px-4 py-3">
                  <p className="text-sm font-medium text-error">
                    Marked unavailable on this date —{" "}
                    {offDay.type === "One-time"
                      ? "one-time off-day"
                      : `recurring off-day (every ${offDay.weekday})`}
                    {offDay.reason ? ` · ${offDay.reason}` : ""}
                  </p>
                </div>
              )}

              {/* Student transport commitment */}
              <div>
                <p className="mb-2 text-sm font-medium text-text">Student Transport</p>

                {studentTransportTime ? (
                  <div
                    className={`rounded-md border px-4 py-3 ${
                      offDay ? "border-border bg-surface opacity-70" : "border-border bg-white"
                    }`}
                  >
                    <p className="text-sm font-medium text-text">
                      Used for student transport on this day until{" "}
                      {formatTimeDisplay(studentTransportTime)}
                    </p>

                    <p className="mt-1 text-sm text-text-muted">
                      Requisition allocations cannot start before this time on {weekday}.
                    </p>
                  </div>
                ) : (
                  <p className={EMPTY_STATE_CLASS}>
                    This vehicle is free all day on {weekday ?? "this date"} — no student transport
                    schedule applies.
                  </p>
                )}
              </div>

              {/* Requisition allocations on this date */}
              <div>
                <p className="mb-2 text-sm font-medium text-text">Requisition Allocations</p>

                {dayAllocations.length === 0 ? (
                  <p className={EMPTY_STATE_CLASS}>
                    No requisition trips allocated to this vehicle on {formatDate(date)}.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {dayAllocations.map((allocation) => (
                      <li
                        key={allocation.tripId}
                        className="rounded-md border border-border bg-white px-4 py-3"
                      >
                        <p className="text-sm font-medium text-text">
                          {formatTimeDisplay(allocation.startTime)}–
                          {formatTimeDisplay(allocation.endTime)}
                        </p>
                        <p className="mt-0.5 text-sm text-text-muted">{allocation.purpose}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
