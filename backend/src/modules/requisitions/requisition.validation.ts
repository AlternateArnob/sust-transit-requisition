import type { RequestedVehicleCategory, RequisitionType } from "../../config/constants.js";
import { MAX_ROUTE_LENGTH } from "../../config/constants.js";
import { validation, type ErrorDetail } from "../../errors/AppError.js";
import { PHONE_PATTERN } from "../../http/fields.js";
import {
  MIN_ROUTE_STOPS,
  buildTripFromInput,
  isWithinHoldWindow,
} from "../../domain/validators.js";
import { toMinutes } from "../../domain/schedule.js";
import type {
  CreateRequisitionBody,
  TransportUserInput,
  TripInput,
} from "./requisition.schemas.js";

// What differs between a draft and a submission (Part 1 §11.10, §12.7):
//  - a DRAFT is not validated: trips are stored when they are complete enough for the database to
//    hold them, the others are dropped (the browser kept an empty draft the same way);
//  - a SUBMISSION is validated completely, and every problem is reported at once with the path of
//    the field (`trips.0.endTime`) so the form can mark it.

export const HOLD_LIMIT_MESSAGE = "This trip exceeds the 3-hour vehicle-hold limit.";
export const DECLARATION_MESSAGE = "You must confirm the declaration before submitting.";

/** A trip as it is stored: route built, times as `HH:mm`. */
export interface PreparedTrip {
  /** The client's id for this trip, if any (reused when it matches a stored trip). */
  id?: string;
  date: string;
  startTime: string;
  endTime: string;
  vehicleCategory: RequestedVehicleCategory;
  route: string;
  stoppageSequence: string[];
}

export interface PreparedRequisition {
  purpose: string;
  trips: PreparedTrip[];
}

const blank = (value: string | null | undefined): boolean => !value || value.trim() === "";

/** `buildTripFromInput` throws a 422; this turns its details into plain list entries. */
function buildRoute(
  type: RequisitionType,
  trip: TripInput,
  index: number,
): { route: string; stoppageSequence: string[] } | ErrorDetail[] {
  try {
    const built = buildTripFromInput(
      type,
      { destination: trip.destination, routeText: trip.routeText },
      index,
    );
    if (built.route.length > MAX_ROUTE_LENGTH) {
      const field = type === "Personal" ? "destination" : "routeText";
      return [
        {
          path: `trips.${index}.${field}`,
          message: `The route is too long (at most ${MAX_ROUTE_LENGTH} characters).`,
        },
      ];
    }
    return built;
  } catch (error) {
    const details = (error as { details?: unknown }).details;
    if (Array.isArray(details)) return details as ErrorDetail[];
    throw error;
  }
}

/** Date not in the past, and a start/end that fit the 3-hour hold (Part 1 §11.10, §20 item 4). */
export function checkTripTiming(
  trip: { date: string; startTime: string; endTime: string },
  index: number,
  today: string,
  errors: ErrorDetail[],
): void {
  if (trip.date < today) {
    errors.push({ path: `trips.${index}.date`, message: "The trip date cannot be in the past." });
  }
  if (!isWithinHoldWindow(trip.startTime, trip.endTime)) {
    errors.push({
      path: `trips.${index}.endTime`,
      message:
        toMinutes(trip.endTime) < toMinutes(trip.startTime)
          ? "The end time cannot be before the start time."
          : HOLD_LIMIT_MESSAGE,
    });
  }
}

function checkTripCount(type: RequisitionType, count: number, errors: ErrorDetail[]): void {
  if (type === "Personal") {
    if (count !== 1) {
      errors.push({ path: "trips", message: "A personal requisition needs exactly one trip." });
    }
  } else if (count < 1) {
    errors.push({ path: "trips", message: "Add at least one trip." });
  }
}

function checkTransportUser(user: TransportUserInput | undefined, errors: ErrorDetail[]): void {
  if (!user) return;
  if (blank(user.fullName)) {
    errors.push({ path: "transportUser.fullName", message: "The passenger's name is required." });
  }
  if (blank(user.mobile)) {
    errors.push({ path: "transportUser.mobile", message: "The passenger's mobile is required." });
  } else if (!PHONE_PATTERN.test(user.mobile!.trim())) {
    errors.push({ path: "transportUser.mobile", message: "Enter a valid phone number." });
  }
}

/** Full validation for `mode: "submit"`. Throws a 422 listing every problem. */
export function prepareSubmission(body: CreateRequisitionBody, today: string): PreparedRequisition {
  const errors: ErrorDetail[] = [];

  const purpose = (body.purpose ?? "").trim();
  if (!purpose) errors.push({ path: "purpose", message: "Purpose is required." });
  if (body.declarationConfirmed !== true) {
    errors.push({ path: "declarationConfirmed", message: DECLARATION_MESSAGE });
  }
  checkTransportUser(body.transportUser, errors);
  checkTripCount(body.requisitionType, body.trips.length, errors);

  const trips: PreparedTrip[] = [];
  body.trips.forEach((trip, index) => {
    const missing = [
      ["date", trip.date],
      ["startTime", trip.startTime],
      ["endTime", trip.endTime],
    ].filter(([, value]) => blank(value as string | null | undefined));
    for (const [field] of missing) {
      errors.push({ path: `trips.${index}.${field}`, message: "This field is required." });
    }

    const route = buildRoute(body.requisitionType, trip, index);
    if (Array.isArray(route)) errors.push(...route);
    if (missing.length > 0 || Array.isArray(route)) return;

    const timed = { date: trip.date!, startTime: trip.startTime!, endTime: trip.endTime! };
    checkTripTiming(timed, index, today, errors);
    trips.push({
      id: trip.id,
      ...timed,
      vehicleCategory: trip.vehicleCategory,
      route: route.route,
      stoppageSequence: route.stoppageSequence,
    });
  });

  if (errors.length > 0) throw validation(errors);
  return { purpose, trips };
}

/**
 * Lenient preparation for `mode: "draft"`: nothing is required. A trip is kept when it has a date
 * and both times, ends no earlier than it starts (the table's CHECK) and its route can be built.
 */
export function prepareDraft(body: {
  requisitionType: RequisitionType;
  purpose?: string;
  trips: TripInput[];
}): PreparedRequisition {
  const trips: PreparedTrip[] = [];
  body.trips.forEach((trip, index) => {
    if (blank(trip.date) || blank(trip.startTime) || blank(trip.endTime)) return;
    if (toMinutes(trip.endTime!) < toMinutes(trip.startTime!)) return;
    const route = buildRoute(body.requisitionType, trip, index);
    if (Array.isArray(route)) return;
    trips.push({
      id: trip.id,
      date: trip.date!,
      startTime: trip.startTime!,
      endTime: trip.endTime!,
      vehicleCategory: trip.vehicleCategory,
      route: route.route,
      stoppageSequence: route.stoppageSequence,
    });
  });
  return { purpose: (body.purpose ?? "").trim(), trips };
}

/** A stored trip, as `submitDraft` sees it. */
export interface StoredTripForSubmit {
  date: string;
  startTime: string;
  endTime: string;
  stoppageSequence: string[];
}

/** The same rules as a direct submission, applied to a draft that is already stored. */
export function validateStoredDraft(
  draft: {
    requisitionType: RequisitionType;
    purpose: string;
    trips: StoredTripForSubmit[];
    declarationConfirmed: boolean | undefined;
  },
  today: string,
): void {
  const errors: ErrorDetail[] = [];
  if (!draft.purpose.trim()) errors.push({ path: "purpose", message: "Purpose is required." });
  if (draft.declarationConfirmed !== true) {
    errors.push({ path: "declarationConfirmed", message: DECLARATION_MESSAGE });
  }
  checkTripCount(draft.requisitionType, draft.trips.length, errors);
  draft.trips.forEach((trip, index) => {
    checkTripTiming(trip, index, today, errors);
    if (draft.requisitionType !== "Personal" && trip.stoppageSequence.length < MIN_ROUTE_STOPS) {
      errors.push({
        path: `trips.${index}.routeText`,
        message: `Route must have at least ${MIN_ROUTE_STOPS} stops`,
      });
    }
  });
  if (errors.length > 0) throw validation(errors);
}
