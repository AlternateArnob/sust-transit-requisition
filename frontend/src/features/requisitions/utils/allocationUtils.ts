import type { Requisition, Trip } from "@/types";

/**
 * Trips that still need a vehicle before the In-Charge can forward the requisition. A rejected trip
 * needs none. This only drives the button and the hint: the server refuses a forward with a trip
 * that has no vehicle, whatever the client shows.
 */
export function getTripsMissingVehicleAssignment(requisition: Requisition): Trip[] {
  return requisition.trips.filter((trip) => trip.status !== "Rejected" && !trip.allocation);
}

export function canForwardToAdministrator(requisition: Requisition): boolean {
  return getTripsMissingVehicleAssignment(requisition).length === 0;
}
