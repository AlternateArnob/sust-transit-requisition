import { useState } from "react";
import { DRIVER_DESIGNATIONS, type DriverDesignation, type Driver } from "@/types";
import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { DriverInput } from "@/shared/api/drivers";
import { buttonClass } from "@/shared/ui/buttonStyles";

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

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!name.trim()) {
      return;
    }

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
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Name */}
      <div>
        <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-text">
          Driver Name
        </label>

        <input
          id="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Enter driver name"
          className="
            h-10 w-full rounded-md
            border border-border
            px-3 text-sm text-text
            outline-none
            placeholder:text-text-muted
            focus:border-secondary
            focus:ring-1
            focus:ring-secondary
          "
        />
      </div>

      {/* Designation */}
      <div>
        <label htmlFor="designation" className="mb-1.5 block text-sm font-medium text-text">
          Designation
        </label>

        <select
          id="designation"
          value={designation}
          onChange={(event) => setDesignation(event.target.value as DriverDesignation)}
          className="
            h-10 w-full rounded-md
            border border-border
            bg-white px-3
            text-sm text-text
            outline-none
            focus:border-secondary
            focus:ring-1
            focus:ring-secondary
          "
        >
          {DRIVER_DESIGNATIONS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      {/* Phone */}
      <div>
        <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-text">
          Phone
        </label>

        <input
          id="phone"
          type="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="Enter phone number"
          className="
            h-10 w-full rounded-md
            border border-border
            px-3 text-sm text-text
            outline-none
            placeholder:text-text-muted
            focus:border-secondary
            focus:ring-1
            focus:ring-secondary
          "
        />
      </div>

      {error ? (
        <p className="rounded-md border border-error/30 bg-error-bg/50 px-3 py-2 text-sm text-error">
          {error}
        </p>
      ) : null}

      {/* Buttons */}
      <div className="flex justify-end gap-3 border-t border-border pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="
            h-10 rounded-md
            border border-border
            px-4
            text-sm font-medium text-secondary
            hover:bg-surface
          "
        >
          Cancel
        </button>

        <button type="submit" disabled={busy} className={buttonClass("primary")}>
          {busy ? "Saving…" : driver ? "Save Changes" : "Add Driver"}
        </button>
      </div>
    </form>
  );
}
