import { type FormEvent, useState } from "react";

import useDrivers from "@/features/fleet/hooks/useDrivers";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import { type GuardConflict, guardConflict } from "@/shared/api/guardConflict";
import type { VehicleInput } from "@/shared/api/vehicles";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import FormField from "@/shared/ui/FormField";
import GuardConflictNotice from "@/shared/ui/GuardConflictNotice";
import Input from "@/shared/ui/Input";
import Select from "@/shared/ui/Select";
import {
  type Vehicle,
  VEHICLE_CATEGORIES,
  VEHICLE_STATUSES,
  type VehicleCategory,
  type VehicleStatus,
} from "@/types";

interface VehicleFormProps {
  vehicle?: Vehicle;
  /** Rejects with the server's error (duplicate registration, stranded allocations, ...). */
  onSubmit: (input: VehicleInput) => Promise<unknown>;
  onCancel: () => void;
}

interface FormErrors {
  registrationNumber?: string;
  category?: string;
  operationalStatus?: string;
}

export default function VehicleForm({ vehicle, onSubmit, onCancel }: VehicleFormProps) {
  const isEditing = Boolean(vehicle);

  const { drivers } = useDrivers();

  /*
   * Only show:
   * 1. Active drivers
   * 2. Drivers who are unassigned
   * 3. The driver currently assigned to this vehicle when editing
   */
  const availableDrivers = drivers.filter(
    (member) =>
      member.status === "Active" &&
      (!member.permanentVehicleId || member.permanentVehicleId === vehicle?.id),
  );

  const [registrationNumber, setRegistrationNumber] = useState(vehicle?.registrationNumber ?? "");

  const [category, setCategory] = useState<VehicleCategory>(
    vehicle?.category ?? VEHICLE_CATEGORIES[0],
  );

  const [fuelType, setFuelType] = useState(vehicle?.fuelType ?? "");

  const [operationalStatus, setOperationalStatus] = useState<VehicleStatus>(
    vehicle?.operationalStatus ?? "Active",
  );

  const [permanentDriverId, setPermanentDriverId] = useState(vehicle?.permanentDriverId ?? "");

  const [availableForRequisition, setAvailableForRequisition] = useState(
    vehicle?.availableForRequisition ?? true,
  );

  const [errors, setErrors] = useState<FormErrors>({});

  const [submitError, setSubmitError] = useState("");
  const [submitConflict, setSubmitConflict] = useState<GuardConflict | null>(null);

  function validate(): boolean {
    const newErrors: FormErrors = {};

    if (!registrationNumber.trim()) {
      newErrors.registrationNumber = "Registration number is required.";
    }

    if (!category) {
      newErrors.category = "Category is required.";
    }

    if (!operationalStatus) {
      newErrors.operationalStatus = "Operational status is required.";
    }

    setErrors(newErrors);

    return Object.keys(newErrors).length === 0;
  }

  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSubmitError("");
    setSubmitConflict(null);

    if (!validate()) {
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        registrationNumber: registrationNumber.trim().toUpperCase(),
        category,
        fuelType: fuelType.trim() || null,
        operationalStatus,
        availableForRequisition,
        permanentDriverId: permanentDriverId || null,
      });
    } catch (error) {
      setSubmitConflict(guardConflict(error));
      setSubmitError(Object.values(fieldErrors(error))[0] ?? errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <FormField label="Registration Number" required error={errors.registrationNumber}>
        <Input
          type="text"
          value={registrationNumber}
          onChange={(event) => setRegistrationNumber(event.target.value)}
          placeholder="e.g. SUST-001"
        />
      </FormField>

      <FormField label="Category" required error={errors.category}>
        <Select
          value={category}
          onChange={(event) => setCategory(event.target.value as VehicleCategory)}
          options={VEHICLE_CATEGORIES}
        />
      </FormField>

      <FormField label="Fuel Type">
        <Input
          type="text"
          value={fuelType}
          onChange={(event) => setFuelType(event.target.value)}
          placeholder="e.g. Diesel"
        />
      </FormField>

      <FormField label="Operational Status" required error={errors.operationalStatus}>
        <Select
          value={operationalStatus}
          onChange={(event) => setOperationalStatus(event.target.value as VehicleStatus)}
          options={VEHICLE_STATUSES}
        />
      </FormField>

      <FormField label="Driver">
        <Select
          value={permanentDriverId}
          onChange={(event) => setPermanentDriverId(event.target.value)}
          placeholder="No Driver"
          options={availableDrivers.map((driver) => ({
            value: driver.id,
            label: `${driver.name} — ${driver.designation}`,
          }))}
        />
      </FormField>

      <fieldset>
        <legend className="mb-1 block text-sm font-medium text-text">
          Available for Requisition
        </legend>
        <div className="flex gap-5">
          {[true, false].map((option) => (
            <label key={String(option)} className="flex items-center gap-2 text-sm text-text">
              <input
                type="radio"
                name="availableForRequisition"
                checked={availableForRequisition === option}
                onChange={() => setAvailableForRequisition(option)}
                className="accent-primary"
              />
              {option ? "Yes" : "No"}
            </label>
          ))}
        </div>
      </fieldset>

      {submitConflict ? (
        <GuardConflictNotice conflict={submitConflict} />
      ) : (
        <ErrorBanner>{submitError}</ErrorBanner>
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
