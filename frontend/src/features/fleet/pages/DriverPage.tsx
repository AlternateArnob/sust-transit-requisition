import { Pencil, Plus, Search, Trash2, UserCheck, UserX } from "lucide-react";
import { useState } from "react";

import DriverForm from "@/features/fleet/components/DriverForm";
import useDrivers from "@/features/fleet/hooks/useDrivers";
import useVehicles from "@/features/fleet/hooks/useVehicles";
import { errorMessage } from "@/shared/api/client";
import type { DriverInput } from "@/shared/api/drivers";
import Button from "@/shared/ui/Button";
import DataTable from "@/shared/ui/DataTable";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import FilterBar from "@/shared/ui/FilterBar";
import Input from "@/shared/ui/Input";
import Modal from "@/shared/ui/Modal";
import PageTitle from "@/shared/ui/PageTitle";
import Select from "@/shared/ui/Select";
import useConfirm from "@/shared/ui/useConfirm";
import { type Driver, DRIVER_STATUSES } from "@/types";

export default function DriverPage() {
  const {
    drivers,
    isLoading,
    error,
    addDriver,
    updateDriver,
    deactivateDriver,
    activateDriver,
    deleteDriver,
  } = useDrivers();
  const { vehicles } = useVehicles();
  const { confirm, confirmDialog } = useConfirm();

  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);

  const query = search.trim().toLowerCase();
  const filteredDrivers = drivers.filter(
    (member) =>
      (member.name.toLowerCase().includes(query) ||
        member.designation.toLowerCase().includes(query)) &&
      (statusFilter === "" || member.status === statusFilter),
  );

  function vehicleRegistration(vehicleId?: string): string {
    const vehicle = vehicleId ? vehicles.find((item) => item.id === vehicleId) : undefined;
    return vehicle?.registrationNumber ?? "Unassigned";
  }

  async function run(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
  }

  async function handleDeactivate(member: Driver) {
    const confirmed = await confirm({
      title: "Deactivate driver",
      message: `Deactivate ${member.name}? They can be activated again later.`,
      confirmLabel: "Deactivate",
    });
    if (confirmed) await run(() => deactivateDriver(member.id));
  }

  async function handleDelete(member: Driver) {
    const confirmed = await confirm({
      title: "Delete driver",
      message: `Permanently delete ${member.name}? This cannot be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (confirmed) await run(() => deleteDriver(member.id));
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
      <PageTitle
        title="Driver Management"
        subtitle={`Manage university drivers (${drivers.length} drivers)`}
        actions={
          <Button icon={Plus} onClick={() => setIsAddModalOpen(true)}>
            Add Driver
          </Button>
        }
      />

      <ErrorBanner>{actionError}</ErrorBanner>

      <FilterBar>
        <Input
          icon={Search}
          type="search"
          aria-label="Search drivers by name or designation"
          placeholder="Search drivers..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="md:flex-1"
        />
        <Select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          placeholder="All Statuses"
          options={DRIVER_STATUSES}
          className="md:w-48"
        />
      </FilterBar>

      <DataTable
        striped
        isLoading={isLoading}
        error={error}
        rows={filteredDrivers}
        rowKey={(member) => member.id}
        emptyTitle="No drivers found"
        emptyDescription="Try changing your search or filters."
        columns={[
          { header: "Driver", className: "font-medium", render: (member) => member.name },
          {
            header: "Designation",
            className: "text-text-muted",
            render: (member) => member.designation,
          },
          {
            header: "Phone",
            className: "text-text-muted",
            render: (member) => member.phone ?? "—",
          },
          {
            header: "Status",
            render: (member) => (
              <span className={member.status === "Active" ? "text-success" : "text-text-muted"}>
                {member.status}
              </span>
            ),
          },
          {
            header: "Vehicle",
            className: "font-medium text-secondary",
            render: (member) => vehicleRegistration(member.permanentVehicleId),
          },
          {
            header: "Actions",
            align: "right",
            render: (member) => (
              <div className="flex justify-end gap-3">
                <Button icon={Pencil} variant="link" onClick={() => setEditingDriver(member)}>
                  Edit
                </Button>
                {member.status === "Active" ? (
                  <Button
                    icon={UserX}
                    variant="linkWarning"
                    onClick={() => void handleDeactivate(member)}
                  >
                    Deactivate
                  </Button>
                ) : (
                  <Button
                    icon={UserCheck}
                    variant="linkSuccess"
                    onClick={() => void run(() => activateDriver(member.id))}
                  >
                    Activate
                  </Button>
                )}
                <Button
                  icon={Trash2}
                  variant="linkDanger"
                  onClick={() => void handleDelete(member)}
                >
                  Delete
                </Button>
              </div>
            ),
          },
        ]}
      />

      {isAddModalOpen ? (
        <Modal title="Add Driver" onClose={() => setIsAddModalOpen(false)}>
          <DriverForm onSubmit={handleDriverSubmit} onCancel={() => setIsAddModalOpen(false)} />
        </Modal>
      ) : null}

      {editingDriver ? (
        <Modal title="Edit Driver" onClose={() => setEditingDriver(null)}>
          <DriverForm
            key={editingDriver.id}
            driver={editingDriver}
            onSubmit={handleDriverSubmit}
            onCancel={() => setEditingDriver(null)}
          />
        </Modal>
      ) : null}

      {confirmDialog}
    </div>
  );
}
