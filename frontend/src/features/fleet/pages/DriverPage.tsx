import { useState } from "react";

import useDrivers from "@/features/fleet/hooks/useDrivers";
import useVehicles from "@/features/fleet/hooks/useVehicles";

import Modal from "@/shared/ui/Modal";
import DriverForm from "@/features/fleet/components/DriverForm";

import type { Driver } from "@/types";
import type { DriverInput } from "@/shared/api/drivers";
import { buttonClass } from "@/shared/ui/buttonStyles";
import PageTitle from "@/shared/ui/PageTitle";
import { ERROR_BANNER_CLASS, TABLE_CARD_CLASS, TABLE_HEAD_CLASS } from "@/shared/ui/formStyles";
import { errorMessage } from "@/shared/api/client";

export default function DriverPage() {
  const { drivers, addDriver, updateDriver, deactivateDriver, activateDriver, deleteDriver } =
    useDrivers();
  const { vehicles } = useVehicles();
  const [actionError, setActionError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);

  const filteredDriver = drivers.filter((member) => {
    const matchesSearch =
      member.name.toLowerCase().includes(search.toLowerCase()) ||
      member.designation.toLowerCase().includes(search.toLowerCase());

    const matchesStatus = statusFilter === "" || member.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  function getVehicleRegistration(vehicleId?: string) {
    if (!vehicleId) {
      return "Unassigned";
    }

    const vehicle = vehicles.find((item) => item.id === vehicleId);
    return vehicle?.registrationNumber ?? "Unassigned";
  }

  function handleDeactivate(member: Driver) {
    const confirmed = window.confirm(`Are you sure you want to deactivate ${member.name}?`);

    if (confirmed) void run(() => deactivateDriver(member.id));
  }

  function handleActivate(member: Driver) {
    void run(() => activateDriver(member.id));
  }

  function handleDelete(member: Driver) {
    const confirmed = window.confirm(`Permanently delete ${member.name}? This cannot be undone.`);

    if (confirmed) void run(() => deleteDriver(member.id));
  }

  async function handleDriverSubmit(input: DriverInput) {
    if (editingDriver) {
      await updateDriver(editingDriver.id, input);
      setEditingDriver(null);
    } else {
      await addDriver(input);
      setIsAddModalOpen(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <PageTitle
          title="Driver Management"
          subtitle={<>Manage university drivers ({drivers.length} drivers)</>}
        />

        <button
          type="button"
          onClick={() => setIsAddModalOpen(true)}
          className={buttonClass("primary")}
        >
          + Add Driver
        </button>
      </div>

      {actionError ? <p className={ERROR_BANNER_CLASS}>{actionError}</p> : null}

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-white shadow-sm p-4 md:flex-row">
        <input
          type="text"
          placeholder="Search drivers..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-10 w-full rounded-md border border-border bg-white px-3 text-sm text-text outline-none placeholder:text-text-muted focus:border-secondary focus:ring-1 focus:ring-secondary md:flex-1"
        />

        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="h-10 rounded-md border border-border bg-white px-3 text-sm text-text outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
        >
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className={TABLE_CARD_CLASS}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className={TABLE_HEAD_CLASS}>
              <tr>
                <th className="px-4 py-3 font-semibold">Driver</th>
                <th className="px-4 py-3 font-semibold">Designation</th>
                <th className="px-4 py-3 font-semibold">Phone</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Vehicle</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredDriver.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="font-medium text-text">No drivers found</p>
                    <p className="mt-1 text-sm text-text-muted">
                      Try changing your search or filters.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredDriver.map((member, index) => (
                  <tr
                    key={member.id}
                    className={`border-t border-border ${
                      index % 2 === 1 ? "bg-surface" : "bg-white"
                    }`}
                  >
                    <td className="px-4 py-3 font-medium text-text">{member.name}</td>

                    <td className="px-4 py-3 text-text-muted">{member.designation}</td>

                    <td className="px-4 py-3 text-text-muted">{member.phone ?? "—"}</td>

                    <td className="px-4 py-3">
                      <span
                        className={member.status === "Active" ? "text-success" : "text-text-muted"}
                      >
                        {member.status}
                      </span>
                    </td>

                    <td className="px-4 py-3 font-medium text-secondary">
                      {getVehicleRegistration(member.permanentVehicleId)}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setEditingDriver(member)}
                          className="text-sm font-medium text-secondary hover:underline"
                        >
                          Edit
                        </button>

                        {member.status === "Active" ? (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(member)}
                            className="text-sm font-medium text-warning hover:underline"
                          >
                            Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleActivate(member)}
                            className="text-sm font-medium text-success hover:underline"
                          >
                            Activate
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDelete(member)}
                          className="text-sm font-medium text-error hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isAddModalOpen && (
        <Modal title="Add Driver" onClose={() => setIsAddModalOpen(false)}>
          <DriverForm onSubmit={handleDriverSubmit} onCancel={() => setIsAddModalOpen(false)} />
        </Modal>
      )}

      {editingDriver && (
        <Modal title="Edit Driver" onClose={() => setEditingDriver(null)}>
          <DriverForm
            driver={editingDriver}
            onSubmit={handleDriverSubmit}
            onCancel={() => setEditingDriver(null)}
          />
        </Modal>
      )}
    </div>
  );
}
