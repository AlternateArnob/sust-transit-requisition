import { type FormEvent, useState } from "react";

import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { DriverInput } from "@/shared/api/drivers";
import Button from "@/shared/ui/Button";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import FormField from "@/shared/ui/FormField";
import Input from "@/shared/ui/Input";
import Select from "@/shared/ui/Select";
import { type Driver, DRIVER_DESIGNATIONS, type DriverDesignation } from "@/types";

interface DriverFormProps {
  driver?: Driver;
  /** Rejects with the server's error (invalid phone, ...). */
  onSubmit: (input: DriverInput) => Promise<unknown>;
  onCancel: () => void;
}

export default function DriverForm({ driver, onSubmit, onCancel }: DriverFormProps) {
  const [name, setName] = useState(driver?.name ?? "");
  const [designation, setDesignation] = useState<DriverDesignation>(
    driver?.designation ?? "Driver",
  );
  const [phone, setPhone] = useState(driver?.phone ?? "");
  const [nameError, setNameError] = useState<string | undefined>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setNameError("Enter the driver's name.");
      return;
    }

    setNameError(undefined);
    setError("");
    setBusy(true);
    try {
      // An empty phone clears the number on the server.
      await onSubmit({ name: name.trim(), designation, phone: phone.trim() });
    } catch (caught) {
      setError(Object.values(fieldErrors(caught))[0] ?? errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <FormField label="Driver Name" required error={nameError}>
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Enter driver name"
        />
      </FormField>

      <FormField label="Designation">
        <Select
          value={designation}
          onChange={(event) => setDesignation(event.target.value as DriverDesignation)}
          options={DRIVER_DESIGNATIONS}
        />
      </FormField>

      <FormField label="Phone">
        <Input
          type="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="Enter phone number"
        />
      </FormField>

      <ErrorBanner>{error}</ErrorBanner>

      <div className="flex justify-end gap-3 border-t border-border pt-4">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : driver ? "Save Changes" : "Add Driver"}
        </Button>
      </div>
    </form>
  );
}
