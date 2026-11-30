import type { Requisition, Trip } from "@/types";

/** Requisitions waiting on the Transport In Charge to assign a vehicle
 *  and forward them on (FRD §9). Covers both the freshly-recommended
 *  state and the (rare) case a Transport Administrator sent one back. */
export function isInTransportInChargeQueue(requisition: Requisition): boolean {
  return (
    requisition.status === "Recommended" || requisition.status === "Pending on Transport Office"
  );
}

/**
 * Requisitions waiting on the Transport Administrator's per-trip approve/reject decision (FRD §19).
 * Stricter than the prototype (Part 1 §11.5), and the same rule as the server's: a "Partially
 * Approved" requisition stays here only while a trip is still Pending, so a finished mixed
 * approve/reject requisition leaves the queue. The server computes the status itself; this only
 * decides which actions the page offers.
 */
export function isInTransportAdministratorQueue(requisition: Requisition): boolean {
  if (requisition.status === "Pending Administrator") return true;
  return (
    requisition.status === "Partially Approved" &&
    requisition.trips.some((trip) => trip.status === "Pending")
  );
}

export function isInActiveQueue(requisition: Requisition): boolean {
  return isInTransportInChargeQueue(requisition) || isInTransportAdministratorQueue(requisition);
}

export function getTripStatusCounts(trips: Trip[]) {
  return {
    approved: trips.filter((trip) => trip.status === "Approved").length,
    rejected: trips.filter((trip) => trip.status === "Rejected").length,
    pending: trips.filter((trip) => trip.status === "Pending").length,
  };
}

export function formatDateRange(startDate: string, endDate: string): string {
  return startDate === endDate ? startDate : `${startDate} → ${endDate}`;
}

/** (FRD §18) A visible type badge per requisition, same pill
 *  visual language as the ApplicationStatus badges already used in
 *  RequisitionsPage/RequisitionDetail, so the queue reads as one
 *  consistent tagging system rather than two different UI patterns. */
export function requisitionTypeBadgeClass(type: Requisition["requisitionType"]) {
  if (type === "Personal") return "bg-type-personal-bg text-type-personal";
  if (type === "Departmental/Official") return "bg-type-official-bg text-type-official";
  return "bg-type-club-bg text-type-club"; // Club
}
