export type { Driver, DriverDesignation, DriverStatus } from "./driver";
export type { MileageStatus } from "./mileage";
export type { AppNotification, NotificationType } from "./notification";
export type { OffDayType, VehicleOffDay } from "./offday";
export { OTP_LENGTH } from "./otp";
export type {
  ApplicationStatus,
  RejectionReason,
  Requisition,
  RequisitionType,
  ScheduleType,
  TripStatus,
} from "./requisition";
export { REJECTION_REASONS, REQUISITION_TYPES } from "./requisition";
export type { StudentTransportSchedule, StudentTransportVehicle, Weekday } from "./schedule";
export { WEEKDAYS } from "./schedule";
export type { RequestedVehicleCategory, Trip, TripAllocation } from "./trip";
export type { TripDraft } from "./tripDraft";
export { createEmptyTripDraft, tripToDraft } from "./tripDraft";
export type { ApplicantProfile, OnboardingStep, SessionUser, UserAccount, UserRole } from "./user";
export { APPLICANT_PROFILES, LOCKED_PROFILE_FIELDS_BY_ROLE } from "./user";
export type { Vehicle, VehicleCategory, VehicleStatus } from "./vehicle";
export { VEHICLE_CATEGORIES, VEHICLE_STATUSES } from "./vehicle";

/**
 * FRD §11 lists Senior Driver / Driver / Driver
 * (Grade-1) / Driver (Outsourced) only, with no "Supervisor Driver".
 * Kept here rather than silently dropped for the same reason as
 * VehicleCategory's "Eicher Bus" (types/vehicle.ts) — existing driver
 * records may reference it. Flag to the product owner before removing.
 */
export const DRIVER_DESIGNATIONS = [
  "Supervisor Driver",
  "Senior Driver",
  "Driver",
  "Driver (Grade-1)",
  "Driver (Outsourced)",
] as const;

export const DRIVER_STATUSES = ["Active", "Inactive"] as const;
