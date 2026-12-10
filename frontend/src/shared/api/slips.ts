import { apiRequest } from "./client";

// Slips (Part 1 §12.13). The server authorises the call and returns verified JSON; the PDFs are
// drawn here. A confirmation slip is built from the current data (every download is recorded by the
// server); a duty slip comes from the snapshot taken when the Administrator generated it.

export interface ConfirmationSlipTrip {
  tripId: string;
  date: string;
  startTime: string;
  endTime: string;
  route: string;
  stoppageSequence?: string[] | null;
  status: "Pending" | "Approved" | "Rejected" | "Completed";
  /** Only for Approved and Completed trips. */
  vehicle: { registrationNumber: string; category: string } | null;
  driver: { name: string; phone: string | null } | null;
  rejectionReason?: string;
  rejectionRemarks?: string;
}

export interface ConfirmationSlip {
  slipId: string;
  applicationNo: string;
  generatedAt: string;
  requisition: {
    id: string;
    requisitionType: string;
    purpose: string;
    status: string;
    startDate: string | null;
    endDate: string | null;
  };
  requester: {
    name: string;
    department: string | null;
    type: string;
    profile: string | null;
    contact: string | null;
  };
  trips: ConfirmationSlipTrip[];
  /** `/api/v1/files/:id`; needs the bearer token. */
  signatureUrl?: string;
  /** The head who recommended it, when it went through one. */
  recommender?: {
    name: string;
    designation: string | null;
    department: string | null;
    /** `/api/v1/files/:id`; needs the bearer token. */
    signatureUrl?: string;
  };
}

export interface DutySlipTrip {
  tripId: string;
  date: string;
  startTime: string;
  endTime: string;
  route: string;
  reportingLocation: string;
  reportingTime: string;
  vehicle: { id?: string; registrationNumber: string; category: string };
}

/** One duty slip as the Administrator recorded it. `stale`: a trip it lists now has another vehicle. */
export interface DutySlipRecord {
  id: string;
  generatedAt: string;
  superseded: boolean;
  supersededById?: string;
  stale: boolean;
  trips: DutySlipTrip[];
}

/** A driver of this requisition: the trips a new slip could list, and the slip history. */
export interface DriverDutySlips {
  driverId: string;
  driverName: string;
  driverDesignation: string;
  eligibleTrips: DutySlipTrip[];
  slips: DutySlipRecord[];
}

/** What the duty slip PDF is drawn from. `slipId` is `null` for an In-Charge download (no record). */
export interface DutySlipDocument {
  slipId: string | null;
  applicationNo: string;
  status: "Active" | "Superseded";
  generatedAt: string;
  purpose: string;
  driver: { id: string | null; name: string; designation: string; phone: string | null };
  trips: DutySlipTrip[];
}

/** 409 `INVALID_STATE` until at least one trip is approved. Records a snapshot on every call. */
export const getConfirmationSlip = (requisitionId: string): Promise<ConfirmationSlip> =>
  apiRequest<ConfirmationSlip>(`/requisitions/${requisitionId}/confirmation-slip`);

export const listDutySlips = async (requisitionId: string): Promise<DriverDutySlips[]> =>
  (await apiRequest<{ data: DriverDutySlips[] }>(`/requisitions/${requisitionId}/duty-slips`)).data;

/** Administrator only: records a new slip and supersedes the driver's previous one. */
export const generateDutySlip = (
  requisitionId: string,
  driverId: string,
): Promise<DutySlipDocument> =>
  apiRequest<DutySlipDocument>(`/requisitions/${requisitionId}/duty-slips`, {
    method: "POST",
    body: { driverId },
  });

/** In-Charge and Administrator: the data of the current slip. Creates no record. */
export const getDutySlipData = (
  requisitionId: string,
  driverId: string,
): Promise<DutySlipDocument> =>
  apiRequest<DutySlipDocument>(`/requisitions/${requisitionId}/duty-slips/${driverId}/data`);
