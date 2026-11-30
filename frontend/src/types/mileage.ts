/**
 * The server's reading of a requisition's mileage (`mileageStatus` in the requisition): whether it
 * applies, whether it can be entered yet, and the total once every completed trip has an entry.
 */
export type MileageStatus =
  | { kind: "not-applicable" }
  | { kind: "not-ready" }
  | { kind: "awaiting" }
  | { kind: "recorded"; distanceKm: number };
