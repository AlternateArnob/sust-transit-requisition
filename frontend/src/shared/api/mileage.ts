import type { Requisition } from "@/types";

import { apiRequest } from "./client";
import type { PageMeta } from "./users";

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

/** A trip that needs (or has) a distance, as the Mileage page lists it. */
export interface MileageTrip {
  tripId: string;
  requisitionId: string;
  requesterName: string;
  department?: string;
  date: string;
  startTime: string;
  endTime: string;
  /** `Approved` = its scheduled time has ended; saving the distance completes it. */
  tripStatus: "Approved" | "Completed";
  route: string;
  vehicle: { registrationNumber: string; category: string };
  driverName?: string;
}

export interface RecordedMileage extends MileageTrip {
  id: string;
  distanceKm: number;
  recordedAt: string;
  recordedByName?: string;
}

export interface MileagePage<T> {
  data: T[];
  meta: PageMeta;
}

export interface MileageListParams {
  page?: number;
  pageSize?: number;
}

/** Trips still waiting for a distance: completed ones, and approved ones whose time has ended. */
export const listAwaitingMileage = (
  params: MileageListParams = {},
): Promise<MileagePage<MileageTrip>> =>
  apiRequest<MileagePage<MileageTrip>>("/mileage/awaiting", { query: { ...params } });

/** Distances already recorded, newest first. */
export const listRecordedMileage = (
  params: MileageListParams = {},
): Promise<MileagePage<RecordedMileage>> =>
  apiRequest<MileagePage<RecordedMileage>>("/mileage", { query: { ...params } });

/** Marks an Approved trip Completed (Transport In-Charge only). Independent of mileage. */
export const completeTrip = (tripId: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/trips/${tripId}/complete`, { method: "POST" });

/** One entry per Completed trip of a Teacher's or Officer's personal requisition. */
export const recordMileage = (tripId: string, distanceKm: number): Promise<Requisition> =>
  apiRequest<Requisition>(`/trips/${tripId}/mileage`, { method: "POST", body: { distanceKm } });

/** Applicant and Department Head: their own eligible requisitions. Not paged. */
export const listMyMileage = async (): Promise<MyMileageRequisition[]> =>
  (await apiRequest<{ data: MyMileageRequisition[] }>("/mileage/mine")).data;
