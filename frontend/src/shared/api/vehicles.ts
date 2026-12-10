import type { Vehicle, VehicleCategory, VehicleStatus } from "@/types";

import { apiRequest } from "./client";

// `/vehicles` (Part 1 §12.6). The server checks duplicate registrations, the one-driver-per-vehicle
// rule, and upcoming allocations that an update would strand.

export interface VehicleInput {
  registrationNumber: string;
  category: VehicleCategory;
  /** `null` clears it. */
  fuelType?: string | null;
  operationalStatus: VehicleStatus;
  availableForRequisition: boolean;
  /** `null` unassigns the permanent driver. */
  permanentDriverId?: string | null;
}

export const listVehicles = async (): Promise<Vehicle[]> =>
  (await apiRequest<{ data: Vehicle[] }>("/vehicles")).data;

export const createVehicle = (input: VehicleInput): Promise<Vehicle> =>
  apiRequest<Vehicle>("/vehicles", { method: "POST", body: input });

export const updateVehicle = (id: string, patch: Partial<VehicleInput>): Promise<Vehicle> =>
  apiRequest<Vehicle>(`/vehicles/${id}`, { method: "PATCH", body: patch });

export const deleteVehicle = (id: string): Promise<void> =>
  apiRequest<void>(`/vehicles/${id}`, { method: "DELETE" });
