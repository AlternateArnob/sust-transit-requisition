import type { Vehicle } from "@/types";

export function isVehicleOperationallyAvailable(vehicle: Vehicle): boolean {
  return vehicle.operationalStatus === "Active";
}

export function isVehicleEligibleForRequisition(vehicle: Vehicle): boolean {
  return vehicle.operationalStatus === "Active" && vehicle.availableForRequisition;
}

export function isVehicleAvailable(vehicle: Vehicle): boolean {
  return isVehicleEligibleForRequisition(vehicle);
}
