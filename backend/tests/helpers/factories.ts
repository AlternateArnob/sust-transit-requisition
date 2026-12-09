import { randomUUID } from "node:crypto";
import { db } from "./db.js";

type Row = Record<string, unknown>;

let sequence = 0;
const next = () => ++sequence;

export async function createUser(overrides: Row = {}): Promise<Row> {
  const id = randomUUID();
  const row = { id, email: `user-${id}@sust.edu`, role: "Applicant", ...overrides };
  await db("users").insert(row);
  return row;
}

export async function createDriver(overrides: Row = {}): Promise<Row> {
  const row = { id: randomUUID(), name: `Driver ${next()}`, designation: "Driver", ...overrides };
  await db("drivers").insert(row);
  return row;
}

export async function createVehicle(overrides: Row = {}): Promise<Row> {
  const row = {
    id: randomUUID(),
    registration_number: `DHAKA-METRO-${next()}`,
    category: "Microbus",
    ...overrides,
  };
  await db("vehicles").insert(row);
  return row;
}

export async function createOffDay(vehicleId: string, overrides: Row = {}): Promise<Row> {
  const row = {
    id: randomUUID(),
    vehicle_id: vehicleId,
    type: "One-time",
    off_date: "2026-10-22",
    ...overrides,
  };
  await db("vehicle_off_days").insert(row);
  return row;
}

/** A student-transport entry for a vehicle, e.g. `{ Mon: "18:50", Thu: "17:00" }`. */
export async function createScheduleEntry(
  vehicleId: string,
  schedule: Record<string, string>,
): Promise<Row> {
  const row = { id: randomUUID(), vehicle_id: vehicleId };
  await db("student_transport_vehicles").insert(row);
  const slots = Object.entries(schedule).map(([weekday, free_after]) => ({
    entry_id: row.id,
    weekday,
    free_after,
  }));
  if (slots.length > 0) await db("student_transport_slots").insert(slots);
  return row;
}

export async function createRequisition(requesterId: string, overrides: Row = {}): Promise<Row> {
  const row = {
    id: `TRS-2026-${String(next()).padStart(3, "0")}`,
    requester_id: requesterId,
    requester_name: "Test Requester",
    requisition_type: "Personal",
    purpose: "Test purpose",
    status: "Pending on Transport Office",
    ...overrides,
  };
  await db("requisitions").insert(row);
  return row;
}

export async function createTrip(requisitionId: string, overrides: Row = {}): Promise<Row> {
  const row = {
    id: randomUUID(),
    requisition_id: requisitionId,
    position: 0,
    trip_date: "2026-10-22",
    start_time: "09:00",
    end_time: "11:00",
    route: "Campus to Zindabazar and Return to Campus",
    stoppage_sequence: JSON.stringify(["Campus", "Zindabazar", "Campus"]),
    passenger_groups: "[]",
    ...overrides,
  };
  await db("trips").insert(row);
  return row;
}

export async function createAllocation(
  args: { requisitionId: string; tripId: string; vehicleId: string; allocatedBy: string },
  overrides: Row = {},
): Promise<Row> {
  const row = {
    id: randomUUID(),
    requisition_id: args.requisitionId,
    trip_id: args.tripId,
    vehicle_id: args.vehicleId,
    alloc_date: "2026-10-22",
    start_time: "09:00",
    end_time: "11:00",
    allocated_by: args.allocatedBy,
    allocated_at: new Date(),
    ...overrides,
  };
  await db("allocations").insert(row);
  return row;
}

/** A user + requisition + trip + vehicle, the usual starting point for allocation-style tests. */
export async function createScenario() {
  const requester = await createUser();
  const admin = await createUser({ role: "TransportInCharge" });
  const requisition = await createRequisition(requester.id as string);
  const trip = await createTrip(requisition.id as string);
  const vehicle = await createVehicle();
  return { requester, admin, requisition, trip, vehicle };
}

let unitSequence = 0;

/** A department or office of its own, so a test never depends on the seeded names. */
export async function createUnit(overrides: Row = {}): Promise<Row> {
  unitSequence += 1;
  const row = { kind: "Department", name: `Test Unit ${unitSequence}`, is_active: 1, ...overrides };
  const [id] = await db("directory_units").insert(row);
  return { id, ...row };
}

export async function createDesignation(overrides: Row = {}): Promise<Row> {
  unitSequence += 1;
  const row = { name: `Test Designation ${unitSequence}`, is_active: 1, ...overrides };
  const [id] = await db("designations").insert(row);
  return { id, ...row };
}

/**
 * A directory person (fictional data only). A Teacher by default, in a new department and with a
 * new designation; pass `profile: "Student"` or `"Officer"` and the matching columns for the others.
 */
export async function createDirectoryPerson(overrides: Row = {}): Promise<Row> {
  const id = randomUUID();
  const profile = (overrides.profile as string | undefined) ?? "Teacher";
  const domain = profile === "Student" ? "student.sust.edu" : "sust.edu";
  const unit = profile === "Officer" ? await createUnit({ kind: "Office" }) : await createUnit();
  const designation = profile === "Student" ? null : await createDesignation();
  const row = {
    id,
    email: `person-${id.slice(0, 8)}@${domain}`,
    full_name: `Person ${id.slice(0, 4)}`,
    profile,
    department_id: profile === "Officer" ? null : unit.id,
    office_id: profile === "Officer" ? unit.id : null,
    designation_id: designation?.id ?? null,
    registration_number: profile === "Student" ? `REG-${id.slice(0, 8)}` : null,
    is_active: 1,
    ...overrides,
  };
  await db("directory_people").insert(row);
  return row;
}

/**
 * Makes sure the directory lists `email` (a Student at `@student.sust.edu`, otherwise a Teacher), as
 * registration now requires. Safe to call again and from parallel requests.
 */
export async function listInDirectory(email: string, overrides: Row = {}): Promise<Row> {
  const normalised = email.trim().toLowerCase();
  const existing = await db("directory_people").where({ email: normalised }).first();
  if (existing) return existing;
  const profile = normalised.endsWith("@student.sust.edu") ? "Student" : "Teacher";
  try {
    return await createDirectoryPerson({ email: normalised, profile, ...overrides });
  } catch (error) {
    if ((error as { code?: string }).code !== "ER_DUP_ENTRY") throw error;
    return (await db("directory_people").where({ email: normalised }).first()) as Row;
  }
}
