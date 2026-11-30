import { describe, expect, it } from "vitest";
import type { Requisition, Trip } from "@/types";
import {
  allocationsOf,
  canForwardToAdministrator,
  getTripsMissingVehicleAssignment,
} from "./allocationUtils";

const allocation = (vehicleId: string) => ({
  id: `A-${vehicleId}`,
  vehicleId,
  vehicleRegistrationNumber: "DHAKA-1",
  vehicleCategory: "Car",
  driverId: "D1",
});

const trip = (id: string, status: Trip["status"], withVehicle: boolean): Trip => ({
  id,
  date: "2026-03-10",
  startTime: "09:00",
  endTime: "11:00",
  vehicleCategory: "Car",
  route: "Campus to Airport and Return to Campus",
  status,
  ...(withVehicle ? { allocation: allocation(`V-${id}`) } : {}),
});

const requisitionWith = (trips: Trip[]) => ({ id: "TRS-2026-001", trips }) as Requisition;

describe("canForwardToAdministrator", () => {
  it("needs a vehicle on every trip that is not rejected", () => {
    const missing = requisitionWith([trip("T1", "Pending", true), trip("T2", "Pending", false)]);
    expect(getTripsMissingVehicleAssignment(missing).map((item) => item.id)).toEqual(["T2"]);
    expect(canForwardToAdministrator(missing)).toBe(false);
  });

  it("does not wait for a rejected trip", () => {
    const ready = requisitionWith([trip("T1", "Pending", true), trip("T2", "Rejected", false)]);
    expect(canForwardToAdministrator(ready)).toBe(true);
  });
});

describe("allocationsOf", () => {
  it("lists the allocation embedded in each trip with its requisition and time", () => {
    const list = allocationsOf([
      requisitionWith([trip("T1", "Pending", true), trip("T2", "Pending", false)]),
    ]);
    expect(list).toEqual([
      {
        id: "A-V-T1",
        requisitionId: "TRS-2026-001",
        tripId: "T1",
        vehicleId: "V-T1",
        driverId: "D1",
        date: "2026-03-10",
        startTime: "09:00",
        endTime: "11:00",
      },
    ]);
  });
});
