import type {
  ApplicantProfile,
  ApplicationStatus,
  RequestedVehicleCategory,
  RequisitionType,
  TripStatus,
  UserRole,
} from "../../config/constants.js";
import { env } from "../../config/env.js";
import { toHourMinute, toIso } from "../../db/time.js";
import { getMileageColumnStatus } from "../../domain/mileage.js";
import { isAdminRole } from "../../domain/permissions.js";
import type { RequisitionLike, TripLike } from "../../types/index.js";
import type {
  AllocationRow,
  MileageRow,
  RequisitionRow,
  TripRow,
} from "./requisition.repository.js";

// Response shapes of Part 1 §12.7, matching the frontend's `Requisition` type. Empty optional
// fields are left out of the JSON.

export interface AllocationDto {
  id: string;
  vehicleId: string;
  vehicleRegistrationNumber: string;
  vehicleCategory: string;
  driverId?: string;
  driverName?: string;
  driverPhone?: string;
}

export interface TripDto {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  vehicleCategory: RequestedVehicleCategory;
  route: string;
  stoppageSequence: string[];
  passengerGroups: string[];
  status: TripStatus;
  rejectionReason?: string;
  rejectionRemarks?: string;
  allocation?: AllocationDto;
}

export interface MileageStatusDto {
  kind: "not-applicable" | "not-ready" | "awaiting" | "recorded";
  distanceKm?: number;
}

export interface RequisitionDto {
  id: string;
  requesterId: string;
  requesterName: string;
  applicantProfile?: ApplicantProfile;
  department?: string;
  contactNumber?: string;
  requisitionType: RequisitionType;
  purpose: string;
  /** "" while a draft has no trips yet. */
  startDate: string;
  endDate: string;
  scheduleType: "Single";
  status: ApplicationStatus;
  recommenderId?: string;
  recommenderName?: string;
  recommenderMessage?: string;
  recommendedAt?: string;
  transportOfficeRemarks?: string;
  sendBackNote?: string;
  sentBackBy?: string;
  sentBackAt?: string;
  resubmittedAt?: string;
  supportingDocumentName?: string;
  supportingDocumentUrl?: string;
  createdAt: string;
  trips: TripDto[];
  mileageStatus: MileageStatusDto;
}

/** Who is looking: decides which parts of the requisition are included. */
export interface Viewer {
  id: string;
  role: UserRole;
}

export const fileUrlFor = (fileId: string): string => `${env.API_BASE_PATH}/files/${fileId}`;

const parseList = (value: string[] | string): string[] =>
  typeof value === "string" ? (JSON.parse(value) as string[]) : value;

const text = <K extends string>(key: K, value: string | null | undefined) =>
  value ? ({ [key]: value } as Record<K, string>) : {};

/** The pure-domain view of a requisition (used for the mileage status). */
function toRequisitionLike(row: RequisitionRow, trips: TripRow[]): RequisitionLike {
  return {
    id: row.id,
    status: row.status,
    requisitionType: row.requisition_type,
    applicantProfile: row.applicant_profile,
    trips: trips.map((trip): TripLike => ({
      id: trip.id,
      date: trip.trip_date,
      startTime: toHourMinute(trip.start_time),
      endTime: toHourMinute(trip.end_time),
      status: trip.status,
      vehicleCategory: trip.vehicle_category,
    })),
  };
}

function toMileageStatus(
  row: RequisitionRow,
  trips: TripRow[],
  allocations: AllocationRow[],
  mileage: MileageRow[],
): MileageStatusDto {
  const status = getMileageColumnStatus(
    toRequisitionLike(row, trips),
    allocations.map((allocation) => ({ tripId: allocation.trip_id })),
    mileage.map((entry) => ({
      requisitionId: entry.requisition_id,
      tripId: entry.trip_id,
      distanceKm: Number(entry.distance_km),
    })),
  );
  return status.kind === "recorded"
    ? { kind: "recorded", distanceKm: Math.round(status.distanceKm * 100) / 100 }
    : { kind: status.kind };
}

function toAllocationDto(row: AllocationRow): AllocationDto {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    vehicleRegistrationNumber: row.registration_number,
    vehicleCategory: row.vehicle_category,
    ...text("driverId", row.driver_id),
    ...text("driverName", row.driver_name),
    ...text("driverPhone", row.driver_phone),
  };
}

export interface RequisitionParts {
  row: RequisitionRow;
  trips: TripRow[];
  allocations: AllocationRow[];
  mileage: MileageRow[];
}

/**
 * Builds the DTO for `viewer`:
 *  - the vehicle/driver of a trip (`allocation`) goes to the Transport Office roles, and to the
 *    owner only once the trip is Approved or Completed (an unapproved assignment may still change);
 *  - `transportOfficeRemarks` (the Administrator's note to the In-Charge) is internal to the
 *    Transport Office roles.
 */
export function toRequisitionDto(parts: RequisitionParts, viewer: Viewer): RequisitionDto {
  const { row, trips, allocations, mileage } = parts;
  const isStaff = isAdminRole(viewer.role);
  const isOwner = row.requester_id === viewer.id;
  const allocationByTrip = new Map(allocations.map((a) => [a.trip_id, a]));

  return {
    id: row.id,
    requesterId: row.requester_id,
    requesterName: row.requester_name,
    ...(row.applicant_profile ? { applicantProfile: row.applicant_profile } : {}),
    ...text("department", row.department),
    ...text("contactNumber", row.contact_number),
    requisitionType: row.requisition_type,
    purpose: row.purpose,
    startDate: row.start_date ?? "",
    endDate: row.end_date ?? "",
    scheduleType: row.schedule_type,
    status: row.status,
    ...text("recommenderId", row.recommender_id),
    ...text("recommenderName", row.recommender_name),
    ...text("recommenderMessage", row.recommender_message),
    ...text("recommendedAt", toIso(row.recommended_at)),
    ...(isStaff ? text("transportOfficeRemarks", row.transport_office_remarks) : {}),
    ...text("sendBackNote", row.send_back_note),
    ...text("sentBackBy", row.sent_back_by),
    ...text("sentBackAt", toIso(row.sent_back_at)),
    ...text("resubmittedAt", toIso(row.resubmitted_at)),
    ...(row.supporting_document_file_id
      ? {
          supportingDocumentName: row.document_name ?? "document",
          supportingDocumentUrl: fileUrlFor(row.supporting_document_file_id),
        }
      : {}),
    createdAt: toIso(row.created_at) ?? row.created_at,
    trips: trips.map((trip) => {
      const allocation = allocationByTrip.get(trip.id);
      const showAllocation =
        allocation !== undefined &&
        (isStaff || (isOwner && (trip.status === "Approved" || trip.status === "Completed")));
      return {
        id: trip.id,
        date: trip.trip_date,
        startTime: toHourMinute(trip.start_time),
        endTime: toHourMinute(trip.end_time),
        vehicleCategory: trip.vehicle_category,
        route: trip.route,
        stoppageSequence: parseList(trip.stoppage_sequence),
        passengerGroups: parseList(trip.passenger_groups),
        status: trip.status,
        ...text("rejectionReason", trip.rejection_reason),
        ...text("rejectionRemarks", trip.rejection_remarks),
        ...(showAllocation ? { allocation: toAllocationDto(allocation) } : {}),
      };
    }),
    mileageStatus: toMileageStatus(row, trips, allocations, mileage),
  };
}
