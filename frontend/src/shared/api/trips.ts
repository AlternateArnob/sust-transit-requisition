import type { Driver, RejectionReason, Requisition, Vehicle } from "@/types";

import { apiRequest } from "./client";

// Per-trip calls of the Transport Office (Part 1 §12.9): vehicle options, allocation, and the
// Administrator's decision. The server enforces eligibility and the state rules; a refused call is
// a `409` whose message the caller shows as it is (`VEHICLE_NOT_ELIGIBLE` carries the blockers).

/** One vehicle as `GET /trips/:id/vehicle-options` describes it for a trip. */
export interface VehicleOption {
  vehicle: Vehicle & { permanentDriver?: Driver };
  eligible: boolean;
  /** Why the vehicle cannot take the trip; empty when `eligible`. */
  blockers: string[];
  /** Shown but not blocking (e.g. the category differs from the one requested). */
  warnings: string[];
}

export interface AssignResult {
  requisition: Requisition;
  warnings: string[];
}

/** Every vehicle with its eligibility for the trip; the picker shows all of them. */
export const listVehicleOptions = async (tripId: string): Promise<VehicleOption[]> =>
  (await apiRequest<{ data: VehicleOption[] }>(`/trips/${tripId}/vehicle-options`)).data;

/** Assigns or reassigns. The driver defaults to the vehicle's permanent driver on the server. */
export const assignVehicle = (tripId: string, vehicleId: string): Promise<AssignResult> =>
  apiRequest<AssignResult>(`/trips/${tripId}/allocation`, { method: "PUT", body: { vehicleId } });

export const removeAllocation = (tripId: string): Promise<void> =>
  apiRequest<void>(`/trips/${tripId}/allocation`, { method: "DELETE" });

/** The server re-checks the vehicle before it approves. */
export const approveTrip = (tripId: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/trips/${tripId}/approve`, { method: "POST" });

/** Rejecting releases the trip's allocation on the server. */
export const rejectTrip = (
  tripId: string,
  reason: RejectionReason,
  remarks?: string,
): Promise<Requisition> =>
  apiRequest<Requisition>(`/trips/${tripId}/reject`, {
    method: "POST",
    body: { reason, ...(remarks?.trim() ? { remarks: remarks.trim() } : {}) },
  });

export const resetTripDecision = (tripId: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/trips/${tripId}/reset-decision`, { method: "POST" });
