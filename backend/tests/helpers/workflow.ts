import request from "supertest";
import { expect } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createDriver, createVehicle } from "./factories.js";
import {
  createOnboardedUser,
  createStaff,
  officialTrip,
  personalTrip,
  submitBody,
} from "./requisitions.js";
import { bearer } from "./session.js";

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

export const post = (user: Row, path: string, body: object = {}) =>
  request(app).post(`${BASE}${path}`).set(bearer(user)).send(body);
export const put = (user: Row, path: string, body: object) =>
  request(app).put(`${BASE}${path}`).set(bearer(user)).send(body);
const pad = (n: number) => String(n).padStart(2, "0");

export interface WorkflowOptions {
  /** `Club` (default, several trips allowed) or `Personal` (exactly one trip). */
  requisitionType?: "Club" | "Personal";
  profile?: "Teacher" | "Student" | "Officer";
}

/**
 * A requisition that needs no recommendation (Club by default) with `tripCount` trips, every trip
 * allocated by the In-Charge and the requisition forwarded: it now waits for the Administrator.
 */
export async function forwardedRequisition(tripCount = 1, options: WorkflowOptions = {}) {
  const requisitionType = options.requisitionType ?? "Club";
  const tic = await createStaff("TransportInCharge");
  const ta = await createStaff("TransportAdministrator");
  const applicant = await createOnboardedUser(options.profile ?? "Teacher");
  const trips = Array.from({ length: tripCount }, (_, i) =>
    requisitionType === "Personal"
      ? personalTrip()
      : officialTrip({ startTime: `${pad(9 + i * 3)}:00`, endTime: `${pad(11 + i * 3)}:00` }),
  );
  const body = submitBody({ requisitionType, trips });
  const created = (await post(applicant, "/requisitions", body)).body;
  const tripIds: string[] = created.trips.map((trip: { id: string }) => trip.id);
  const vehicles: Row[] = [];
  for (const tripId of tripIds) vehicles.push(await allocate(tic, tripId));
  expect((await post(tic, `/requisitions/${created.id}/forward`)).status).toBe(200);
  return { tic, ta, applicant, id: created.id as string, tripIds, vehicles };
}

export async function allocate(tic: Row, tripId: string): Promise<Row> {
  const driver = await createDriver();
  const vehicle = await createVehicle({
    category: "Microbus",
    operational_status: "Active",
    available_for_requisition: 1,
    permanent_driver_id: driver.id,
  });
  const res = await put(tic, `/trips/${tripId}/allocation`, { vehicleId: vehicle.id });
  expect(res.status).toBe(200);
  return vehicle;
}


/** A forwarded requisition whose trips the Administrator has all approved. */
export async function approvedRequisition(tripCount = 1, options: WorkflowOptions = {}) {
  const setup = await forwardedRequisition(tripCount, options);
  for (const tripId of setup.tripIds) {
    expect((await post(setup.ta, `/trips/${tripId}/approve`)).status).toBe(200);
  }
  return setup;
}
