import type { Requisition } from "@/types";
import { apiRequest } from "./client";

// Trip completion and mileage (Part 1 §11.7, §12.14). The server decides the status: the last
// mileage entry moves the requisition to `Ready for Accounts`. A refusal is a `409` with its own
// message (`MILEAGE_ALREADY_RECORDED` for a repeat) that the caller shows as it is.

export interface MyMileageEntry {
  tripId: string;
  date: string;
  distanceKm: number;
}

/** One of my mileage-eligible requisitions with the distances recorded so far. */
export interface MyMileageRequisition {
  requisitionId: string;
  purpose: string;
  status: string;
  mileageStatus: NonNullable<Requisition["mileageStatus"]>;
  entries: MyMileageEntry[];
}

/** Marks an Approved trip Completed (In-Charge, Administrator). Independent of mileage. */
export const completeTrip = (tripId: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/trips/${tripId}/complete`, { method: "POST" });

/** One entry per Completed trip of a Teacher's or Officer's personal requisition. */
export const recordMileage = (tripId: string, distanceKm: number): Promise<Requisition> =>
  apiRequest<Requisition>(`/trips/${tripId}/mileage`, { method: "POST", body: { distanceKm } });

/** Applicant and Department Head: their own eligible requisitions. Not paged. */
export const listMyMileage = async (): Promise<MyMileageRequisition[]> =>
  (await apiRequest<{ data: MyMileageRequisition[] }>("/mileage/mine")).data;
