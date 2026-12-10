import type { RejectionReason, TripStatus } from "./requisition";
import type { VehicleCategory } from "./vehicle";

/**
 * A trip may request any specific fleet
 * category, or the sentinel "Any", letting the Transport Office resolve
 * it to whichever vehicle is available at allocation time.
 */
export type RequestedVehicleCategory = VehicleCategory | "Any";

/**
 * The vehicle and driver assigned to a trip, embedded in the trip by the API. The applicant sees it
 * once the trip is Approved or Completed; the Transport Office sees it as soon as it is assigned.
 */
export interface TripAllocation {
  id: string;
  vehicleId: string;
  vehicleRegistrationNumber: string;
  vehicleCategory: string;
  driverId?: string;
  driverName?: string;
  driverPhone?: string;
}

export interface Trip {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  vehicleCategory: RequestedVehicleCategory;
  route: string;
  /** Optional in the API; absent or empty means only `route` is known. */
  stoppageSequence?: string[];
  passengerGroups?: string[];
  status: TripStatus;
  rejectionReason?: RejectionReason;
  rejectionRemarks?: string;
  allocation?: TripAllocation;
}
