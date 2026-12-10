import type { ApplicationStatus, Requisition } from "@/types";

import { apiRequest } from "./client";

// `/dashboard/*` (Part 1 §12.16). Every number is computed by the server; the pages only show them.

export interface TodaysAllocation {
  id: string;
  requisitionId?: string;
  tripId: string;
  vehicleId: string;
  vehicleRegistrationNumber?: string;
  vehicleCategory?: string;
  driverId?: string;
  driverName?: string;
  date: string;
  startTime: string;
  endTime: string;
  requesterName?: string;
  purpose?: string;
  requestedVehicleCategory?: string;
}

export interface OperationsDashboard {
  totalVehicles: number;
  activeVehicles: number;
  underMaintenance: number;
  activeDrivers: number;
  todaysAllocations: TodaysAllocation[];
  /** The size of the caller's own queue, not of every queue. */
  pendingRequisitions: number;
  unreadNotifications: number;
  /** Super Admin only. */
  accounts?: { total: number; byRole: Record<string, number>; deactivated: number };
}

export interface ApplicantDashboard {
  total: number;
  byStatus: Record<ApplicationStatus, number>;
  tripCounts: { Pending: number; Approved: number; Rejected: number; Completed: number };
  pendingMileage: number;
  /** The five newest of the caller's own requisitions. */
  recent: Requisition[];
}

export const getOperationsDashboard = (): Promise<OperationsDashboard> =>
  apiRequest<OperationsDashboard>("/dashboard/operations");

export const getApplicantDashboard = (): Promise<ApplicantDashboard> =>
  apiRequest<ApplicantDashboard>("/dashboard/applicant");
