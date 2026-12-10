import type { OffDayType, VehicleOffDay, Weekday } from "@/types";

import { apiRequest } from "./client";

// `/off-days` (Part 1 §12.7). The server refuses an off-day that clashes with an allocation.

export interface OffDayInput {
  vehicleId: string;
  type: OffDayType;
  /** `YYYY-MM-DD`, for a one-time off-day. */
  date?: string;
  /** For a recurring off-day. */
  weekday?: Weekday;
  reason?: string;
}

export const listOffDays = async (): Promise<VehicleOffDay[]> =>
  (await apiRequest<{ data: VehicleOffDay[] }>("/off-days")).data;

export const createOffDay = (input: OffDayInput): Promise<VehicleOffDay> =>
  apiRequest<VehicleOffDay>("/off-days", { method: "POST", body: input });

export const deleteOffDay = (id: string): Promise<void> =>
  apiRequest<void>(`/off-days/${id}`, { method: "DELETE" });
