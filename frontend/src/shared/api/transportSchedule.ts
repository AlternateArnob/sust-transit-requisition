import type {
  OffDayType,
  StudentTransportSchedule,
  StudentTransportVehicle,
  Weekday,
} from "@/types";

import { apiRequest } from "./client";

// `/transport-schedule` and `/schedule/lookup` (Part 1 §12.7, §12.8).

export const listTransportSchedules = async (): Promise<StudentTransportVehicle[]> =>
  (await apiRequest<{ data: StudentTransportVehicle[] }>("/transport-schedule")).data;

/** Creates or replaces the vehicle's schedule. The server refuses it if it strands an allocation. */
export const saveTransportSchedule = (
  vehicleId: string,
  schedule: StudentTransportSchedule,
): Promise<StudentTransportVehicle> =>
  apiRequest<StudentTransportVehicle>(`/transport-schedule/${vehicleId}`, {
    method: "PUT",
    body: { schedule },
  });

export const deleteTransportSchedule = (vehicleId: string): Promise<void> =>
  apiRequest<void>(`/transport-schedule/${vehicleId}`, { method: "DELETE" });

export interface LookupAllocation {
  tripId: string;
  requisitionId: string;
  startTime: string;
  endTime: string;
  purpose: string;
}

export interface LookupVehicle {
  vehicleId: string;
  registrationNumber: string;
  onOffDay: boolean;
  offDayInfo?: {
    id: string;
    vehicleId: string;
    type: OffDayType;
    date?: string;
    weekday?: Weekday;
    reason?: string;
  };
  studentTransportFreeAfter?: string;
  allocations: LookupAllocation[];
}

export interface ScheduleLookup {
  date: string;
  weekday: Weekday;
  data: LookupVehicle[];
}

export const lookupSchedule = (date: string): Promise<ScheduleLookup> =>
  apiRequest<ScheduleLookup>("/schedule/lookup", { query: { date } });
