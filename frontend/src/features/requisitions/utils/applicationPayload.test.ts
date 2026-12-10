import { describe, expect, it } from "vitest";

import { ApiError } from "@/shared/api/client";
import type { TripDraft } from "@/types";

import { applicationErrors, buildRequisitionInput } from "./applicationPayload";

const trip = (overrides: Partial<TripDraft> = {}): TripDraft => ({
  id: "11111111-1111-4111-8111-111111111111",
  date: "2026-12-10",
  startTime: "09:00",
  endTime: "11:00",
  vehicleCategory: "Any",
  destination: " Zindabazar ",
  routeText: "Campus -> Amborkhana -> Campus",
  ...overrides,
});

const base = {
  purpose: " Field visit ",
  declarationConfirmed: true,
  sameAsRequester: true,
  transportUser: { fullName: "", designation: "", mobile: "" },
};

describe("buildRequisitionInput", () => {
  it("sends only the destination for a Personal trip and only the route text otherwise", () => {
    const personal = buildRequisitionInput({
      ...base,
      requisitionType: "Personal",
      trips: [trip()],
    });
    expect(personal.trips[0]).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      date: "2026-12-10",
      startTime: "09:00",
      endTime: "11:00",
      vehicleCategory: "Any",
      destination: "Zindabazar",
    });

    const official = buildRequisitionInput({
      ...base,
      requisitionType: "Departmental/Official",
      trips: [trip()],
    });
    expect(official.trips[0]).toMatchObject({ routeText: "Campus -> Amborkhana -> Campus" });
    expect(official.trips[0]).not.toHaveProperty("destination");
  });

  it("sends blank date and times as null and no transport user when it is the requester", () => {
    const input = buildRequisitionInput({
      ...base,
      requisitionType: "Personal",
      trips: [trip({ date: "", startTime: "", endTime: "" })],
    });
    expect(input.trips[0]).toMatchObject({ date: null, startTime: null, endTime: null });
    expect(input.purpose).toBe("Field visit");
    expect(input).not.toHaveProperty("transportUser");
  });

  it("sends the transport user when it is somebody else", () => {
    const input = buildRequisitionInput({
      ...base,
      sameAsRequester: false,
      transportUser: { fullName: " Rahim ", designation: "", mobile: "01700000000" },
      requisitionType: "Personal",
      trips: [trip()],
    });
    expect(input.transportUser).toEqual({
      fullName: "Rahim",
      designation: "",
      mobile: "01700000000",
    });
  });
});

describe("applicationErrors", () => {
  const validation = (details: Array<{ path: string; message: string }>) =>
    new ApiError({ status: 422, code: "VALIDATION_ERROR", message: "Invalid", details });
  const trips = [{ id: "t-1" }, { id: "t-2" }];

  it("places server field errors on the form's keys", () => {
    const { fields, banner } = applicationErrors(
      validation([
        { path: "purpose", message: "Purpose is required." },
        { path: "transportUser.mobile", message: "Enter a valid phone number." },
        { path: "trips.1.date", message: "The trip date cannot be in the past." },
        { path: "trips.0.endTime", message: "This trip exceeds the 3-hour vehicle-hold limit." },
        { path: "trips.0.routeText", message: "Route must have at least 2 stops" },
      ]),
      trips,
    );
    expect(fields).toEqual({
      reason: "Purpose is required.",
      mobile: "Enter a valid phone number.",
      "date-t-2": "The trip date cannot be in the past.",
      "holdLimit-t-1": "This trip exceeds the 3-hour vehicle-hold limit.",
      "route-t-1": "Route must have at least 2 stops",
    });
    expect(banner).toBeUndefined();
  });

  it("shows what has no field (a 409, a trip count) as the server worded it", () => {
    expect(
      applicationErrors(
        new ApiError({
          status: 409,
          code: "PROFILE_INCOMPLETE",
          message: "Complete your profile (including your signature) before submitting.",
        }),
        trips,
      ),
    ).toEqual({
      fields: {},
      banner: "Complete your profile (including your signature) before submitting.",
    });
    expect(
      applicationErrors(validation([{ path: "trips", message: "Add at least one trip." }]), trips)
        .banner,
    ).toBe("Add at least one trip.");
  });
});
