import type { Allocation, Requisition, Trip } from "@/types";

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

/**
 * TEMPORARY. The API embeds the allocation in each trip; the slip PDFs, the mileage helpers and two
 * dashboards still read a flat list of allocations. This builds that list from the trips, so they
 * keep working until the slips and mileage step (23.8) and the dashboards step (23.11) move them
 * onto the API. Deleted together with the last caller.
 */
export function allocationsOf(requisitions: Requisition[]): Allocation[] {
  return requisitions.flatMap((requisition) =>
    requisition.trips.flatMap((trip): Allocation[] =>
      trip.allocation
        ? [
            {
              id: trip.allocation.id,
              requisitionId: requisition.id,
              tripId: trip.id,
              vehicleId: trip.allocation.vehicleId,
              ...(trip.allocation.driverId ? { driverId: trip.allocation.driverId } : {}),
              date: trip.date,
              startTime: trip.startTime,
              endTime: trip.endTime,
            },
          ]
        : [],
    ),
  );
}
