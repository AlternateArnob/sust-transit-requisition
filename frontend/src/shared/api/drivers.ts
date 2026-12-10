import type { Driver, DriverDesignation } from "@/types";

import { apiRequest } from "./client";

// `/drivers` (Part 1 §12.5). The permanent-vehicle link is owned by `/vehicles`; deactivating a
// driver clears it on the server.

export interface DriverInput {
  name: string;
  designation: DriverDesignation;
  /** An empty string removes the number. */
  phone?: string;
}

export const listDrivers = async (): Promise<Driver[]> =>
  (await apiRequest<{ data: Driver[] }>("/drivers")).data;

export const createDriver = (input: DriverInput): Promise<Driver> =>
  apiRequest<Driver>("/drivers", { method: "POST", body: input });

export const updateDriver = (id: string, patch: Partial<DriverInput>): Promise<Driver> =>
  apiRequest<Driver>(`/drivers/${id}`, { method: "PATCH", body: patch });

export const deactivateDriver = (id: string): Promise<Driver> =>
  apiRequest<Driver>(`/drivers/${id}/deactivate`, { method: "POST" });

export const activateDriver = (id: string): Promise<Driver> =>
  apiRequest<Driver>(`/drivers/${id}/activate`, { method: "POST" });

export const deleteDriver = (id: string): Promise<void> =>
  apiRequest<void>(`/drivers/${id}`, { method: "DELETE" });
