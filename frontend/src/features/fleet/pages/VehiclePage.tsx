import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";

import VehicleForm from "@/features/fleet/components/VehicleForm";
import useDrivers from "@/features/fleet/hooks/useDrivers";
import useVehicles from "@/features/fleet/hooks/useVehicles";
import { errorMessage } from "@/shared/api/client";
import type { VehicleInput } from "@/shared/api/vehicles";
import Button from "@/shared/ui/Button";
import DataTable from "@/shared/ui/DataTable";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import FilterBar from "@/shared/ui/FilterBar";
import Input from "@/shared/ui/Input";
import Modal from "@/shared/ui/Modal";
import PageTitle from "@/shared/ui/PageTitle";
import Select from "@/shared/ui/Select";
import { VehicleStatusBadge } from "@/shared/ui/StatusBadge";
import useConfirm from "@/shared/ui/useConfirm";
import { type Vehicle, VEHICLE_CATEGORIES, VEHICLE_STATUSES } from "@/types";

export default function VehiclePage() {
  const { vehicles, isLoading, error, addVehicle, updateVehicle, deleteVehicle } = useVehicles();
  const { drivers } = useDrivers();
  const { confirm, confirmDialog } = useConfirm();

  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);

  const query = search.trim().toLowerCase();
  const filteredVehicles = vehicles.filter(
    (vehicle) =>
      vehicle.registrationNumber.toLowerCase().includes(query) &&
      (category === "" || vehicle.category === category) &&
      (status === "" || vehicle.operationalStatus === status),
  );

  function driverName(driverId?: string): string {
    const driver = driverId ? drivers.find((member) => member.id === driverId) : undefined;
    return driver?.name ?? "No Driver";
  }

  async function handleVehicleSubmit(input: VehicleInput) {
    if (editingVehicle) {
      await updateVehicle(editingVehicle.id, input);
      setEditingVehicle(null);
    } else {
      await addVehicle(input);
      setIsAddModalOpen(false);
    }
  }

  async function handleDelete(vehicle: Vehicle) {
    const confirmed = await confirm({
      title: "Delete vehicle",
      message: `Delete ${vehicle.registrationNumber}? This cannot be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!confirmed) return;
    setActionError(null);
    try {
      // A vehicle with allocation history is refused by the server, with the reason.
      await deleteVehicle(vehicle.id);
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Vehicle Management"
        subtitle={`Manage university transport vehicles (${vehicles.length} vehicles)`}
        actions={
          <Button icon={Plus} onClick={() => setIsAddModalOpen(true)}>
            Add Vehicle
          </Button>
        }
      />

      <ErrorBanner>{actionError}</ErrorBanner>

      <FilterBar>
        <Input
          icon={Search}
          type="search"
          aria-label="Search vehicles by registration"
          placeholder="Search vehicles..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="md:flex-1"
        />
        <Select
          aria-label="Filter by category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          placeholder="All Categories"
          options={VEHICLE_CATEGORIES}
          className="md:w-48"
        />
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          placeholder="All Statuses"
          options={VEHICLE_STATUSES}
          className="md:w-48"
        />
      </FilterBar>

      <DataTable
        striped
        isLoading={isLoading}
        error={error}
        rows={filteredVehicles}
        rowKey={(vehicle) => vehicle.id}
        emptyTitle="No vehicles found"
        emptyDescription="Try changing your search or filters."
        columns={[
          {
            header: "Registration",
            className: "font-medium",
            render: (vehicle) => vehicle.registrationNumber,
          },
          {
            header: "Category",
            className: "text-text-muted",
            render: (vehicle) => vehicle.category,
          },
          {
            header: "Fuel",
            className: "text-text-muted",
            render: (vehicle) => vehicle.fuelType ?? "—",
          },
          {
            header: "Driver",
            className: "font-medium text-secondary",
            render: (vehicle) => driverName(vehicle.permanentDriverId),
          },
          {
            header: "Status",
            render: (vehicle) => <VehicleStatusBadge status={vehicle.operationalStatus} />,
          },
          {
            header: "Requisition",
            render: (vehicle) =>
              vehicle.availableForRequisition ? (
                <span className="text-success">Yes</span>
              ) : (
                <span className="text-text-muted">No</span>
              ),
          },
          {
            header: "Actions",
            align: "right",
            render: (vehicle) => (
              <div className="flex justify-end gap-3">
                <Button icon={Pencil} variant="link" onClick={() => setEditingVehicle(vehicle)}>
                  Edit
                </Button>
                <Button
                  icon={Trash2}
                  variant="linkDanger"
                  onClick={() => void handleDelete(vehicle)}
                >
                  Delete
                </Button>
              </div>
            ),
          },
        ]}
      />

      {isAddModalOpen ? (
        <Modal title="Add Vehicle" onClose={() => setIsAddModalOpen(false)}>
          <VehicleForm onSubmit={handleVehicleSubmit} onCancel={() => setIsAddModalOpen(false)} />
        </Modal>
      ) : null}

      {editingVehicle ? (
        <Modal title="Edit Vehicle" onClose={() => setEditingVehicle(null)}>
          <VehicleForm
            key={editingVehicle.id}
            vehicle={editingVehicle}
            onSubmit={handleVehicleSubmit}
            onCancel={() => setEditingVehicle(null)}
          />
        </Modal>
      ) : null}

      {confirmDialog}
    </div>
  );
}
