import { errorMessage, fieldErrors } from "@/shared/api/client";
import type { RequisitionInput, TripInput } from "@/shared/api/requisitions";
import type { RequisitionType, TripDraft } from "@/types";

// The application form's state on one side, the API body of Part 1 §12.7 on the other. Nothing
// here decides a status, a route text or a number: the server does.

interface PayloadSource {
  requisitionType: RequisitionType;
  purpose: string;
  declarationConfirmed: boolean;
  sameAsRequester: boolean;
  transportUser: { fullName: string; designation: string; mobile: string };
  trips: TripDraft[];
}

const orNull = (value: string): string | null => (value.trim() ? value : null);

function toTripInput(draft: TripDraft, type: RequisitionType): TripInput {
  return {
    id: draft.id,
    date: orNull(draft.date),
    startTime: orNull(draft.startTime),
    endTime: orNull(draft.endTime),
    vehicleCategory: draft.vehicleCategory,
    ...(type === "Personal"
      ? { destination: draft.destination.trim() }
      : { routeText: draft.routeText.trim() }),
  };
}

export function buildRequisitionInput(source: PayloadSource): RequisitionInput {
  const { transportUser } = source;
  return {
    requisitionType: source.requisitionType,
    purpose: source.purpose.trim(),
    declarationConfirmed: source.declarationConfirmed,
    ...(source.sameAsRequester
      ? {}
      : {
          transportUser: {
            fullName: transportUser.fullName.trim(),
            designation: transportUser.designation.trim(),
            mobile: transportUser.mobile.trim(),
          },
        }),
    trips: source.trips.map((trip) => toTripInput(trip, source.requisitionType)),
  };
}

const TRIP_PATH = /^trips\.(\d+)\.(\w+)$/;

/**
 * Turns a server error into the form's error keys (`date-<tripId>`, `reason`, ...). What does not
 * belong to one field (a 409 such as PROFILE_INCOMPLETE, or "Add at least one trip") is returned as
 * `banner` so it is shown as the server worded it.
 */
export function applicationErrors(
  error: unknown,
  trips: ReadonlyArray<{ id: string }>,
): { fields: Record<string, string>; banner: string | undefined } {
  const fields: Record<string, string> = {};
  const unplaced: string[] = [];

  for (const [path, message] of Object.entries(fieldErrors(error))) {
    const trip = TRIP_PATH.exec(path);
    const tripId = trip ? trips[Number(trip[1])]?.id : undefined;
    let key: string | undefined;
    if (path === "purpose") key = "reason";
    else if (path === "declarationConfirmed") key = "declaration";
    else if (path.startsWith("transportUser.")) key = path.slice("transportUser.".length);
    else if (trip && tripId) {
      const field = trip[2];
      if (field === "date") key = `date-${tripId}`;
      else if (field === "startTime") key = `time-${tripId}`;
      else if (field === "endTime") {
        key = message.includes("3-hour") ? `holdLimit-${tripId}` : `time-${tripId}`;
      } else if (field === "destination") key = `destination-${tripId}`;
      else if (field === "routeText") key = `route-${tripId}`;
    }
    if (key) fields[key] = message;
    else unplaced.push(message);
  }

  // Not a field error at all (a 409, a network failure), or one the form has no place for.
  if (Object.keys(fields).length === 0 && unplaced.length === 0) {
    return { fields, banner: errorMessage(error) };
  }
  return { fields, banner: unplaced.length > 0 ? unplaced.join(" ") : undefined };
}
