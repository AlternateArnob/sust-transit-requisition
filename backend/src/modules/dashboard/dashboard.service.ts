import type { Knex } from "knex";
import {
  APPLICATION_STATUSES,
  TRIP_STATUSES,
  type ApplicationStatus,
  type RequestedVehicleCategory,
  type TripStatus,
  type VehicleCategory,
} from "../../config/constants.js";
import { db } from "../../db/knex.js";
import { toHourMinute } from "../../db/time.js";
import { ADMIN_ROLES } from "../../domain/permissions.js";
import { todayString } from "../../domain/schedule.js";
import type { AuthUser } from "../../middleware/auth.js";
import { ELIGIBLE_PROFILES } from "../mileage/mileage.service.js";
import { unreadCount } from "../notifications/notification.service.js";
import { roleQueue } from "../requisitions/adminRequisition.service.js";
import { toRequisitionDto, type RequisitionDto } from "../requisitions/requisition.mapper.js";
import { listRequisitionRowsByRequester } from "../requisitions/requisition.repository.js";
import { loadParts, viewerOf } from "../requisitions/requisition.service.js";

// Dashboards (Part 1 §12.16). Every number is an aggregate query (`COUNT … GROUP BY`); no table is
// loaded into memory. "Today" is the calendar date in Asia/Dhaka.

/** How many of the applicant's newest requisitions the dashboard lists. */
export const RECENT_REQUISITIONS = 5;

interface GroupRow {
  key: string;
  total: number | string;
}

/** `SELECT COUNT(*)` of a query builder as a plain number. */
const countOf = async (builder: Knex.QueryBuilder): Promise<number> => {
  const row = await builder.count<{ total: number | string }[]>({ total: "*" }).first();
  return Number(row?.total ?? 0);
};

/** `SELECT <column> AS key, COUNT(*) AS total … GROUP BY <column>`. */
const groupedCounts = (builder: Knex.QueryBuilder, column: string): Promise<GroupRow[]> =>
  builder.select({ key: column }).count({ total: "*" }).groupBy(column) as unknown as Promise<
    GroupRow[]
  >;

/** One group of a `GROUP BY` result per key, with the keys that have no rows filled in with 0. */
function zeroFilled<K extends string>(keys: readonly K[], rows: GroupRow[]): Record<K, number> {
  const result = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  for (const row of rows) {
    if (row.key in result) result[row.key as K] = Number(row.total);
  }
  return result;
}

// --- operations (Transport In-Charge, Transport Administrator, Super Admin) ----------------------

export interface TodaysAllocationDto {
  id: string;
  requisitionId: string;
  tripId: string;
  vehicleId: string;
  vehicleRegistrationNumber: string;
  vehicleCategory: VehicleCategory;
  driverId?: string;
  driverName?: string;
  date: string;
  startTime: string;
  endTime: string;
  requesterName: string;
  purpose: string;
  requestedVehicleCategory: RequestedVehicleCategory;
}

export interface OperationsDashboardDto {
  totalVehicles: number;
  activeVehicles: number;
  underMaintenance: number;
  activeDrivers: number;
  todaysAllocations: TodaysAllocationDto[];
  /** Requisitions waiting in the caller's queue (a Super Admin: both queues). */
  pendingRequisitions: number;
  unreadNotifications: number;
  /** Super Admin only: the Transport Office accounts overview the Super Admin dashboard shows. */
  accounts?: AccountsOverviewDto;
}

export interface AccountsOverviewDto {
  total: number;
  byRole: Record<(typeof ADMIN_ROLES)[number], number>;
  deactivated: number;
}

async function vehicleCounts(): Promise<
  Pick<OperationsDashboardDto, "totalVehicles" | "activeVehicles" | "underMaintenance">
> {
  const rows = await groupedCounts(db("vehicles"), "operational_status");
  const byStatus = zeroFilled(["Active", "Under Maintenance", "Out-of-Service"] as const, rows);
  return {
    totalVehicles: byStatus.Active + byStatus["Under Maintenance"] + byStatus["Out-of-Service"],
    activeVehicles: byStatus.Active,
    underMaintenance: byStatus["Under Maintenance"],
  };
}

interface TodaysAllocationRow {
  id: string;
  requisition_id: string;
  trip_id: string;
  vehicle_id: string;
  registration_number: string;
  vehicle_category: VehicleCategory;
  driver_id: string | null;
  driver_name: string | null;
  alloc_date: string;
  start_time: string;
  end_time: string;
  requester_name: string;
  purpose: string;
  requested_category: RequestedVehicleCategory;
}

async function todaysAllocations(today: string): Promise<TodaysAllocationDto[]> {
  const rows = await db("allocations as a")
    .join("vehicles as v", "v.id", "a.vehicle_id")
    .join("requisitions as r", "r.id", "a.requisition_id")
    .join("trips as t", "t.id", "a.trip_id")
    .leftJoin("drivers as d", "d.id", "a.driver_id")
    .where("a.alloc_date", today)
    .select<TodaysAllocationRow[]>([
      "a.id",
      "a.requisition_id",
      "a.trip_id",
      "a.vehicle_id",
      "v.registration_number",
      "v.category as vehicle_category",
      "a.driver_id",
      "d.name as driver_name",
      "a.alloc_date",
      "a.start_time",
      "a.end_time",
      "r.requester_name",
      "r.purpose",
      "t.vehicle_category as requested_category",
    ])
    .orderBy("a.start_time")
    .orderBy("a.end_time")
    .orderBy("a.id");
  return rows.map((row) => ({
    id: row.id,
    requisitionId: row.requisition_id,
    tripId: row.trip_id,
    vehicleId: row.vehicle_id,
    vehicleRegistrationNumber: row.registration_number,
    vehicleCategory: row.vehicle_category,
    ...(row.driver_id ? { driverId: row.driver_id } : {}),
    ...(row.driver_name ? { driverName: row.driver_name } : {}),
    date: row.alloc_date,
    startTime: toHourMinute(row.start_time),
    endTime: toHourMinute(row.end_time),
    requesterName: row.requester_name,
    purpose: row.purpose,
    requestedVehicleCategory: row.requested_category,
  }));
}

async function accountsOverview(): Promise<AccountsOverviewDto> {
  const rows = (await db("users")
    .whereIn("role", [...ADMIN_ROLES])
    .select({ key: "role" })
    .count({ total: "*" })
    .select(db.raw("SUM(is_active = 0) AS deactivated"))
    .groupBy("role")) as unknown as (GroupRow & { deactivated: number | string | null })[];
  const byRole = zeroFilled(ADMIN_ROLES, rows);
  return {
    total: Object.values(byRole).reduce((sum, n) => sum + n, 0),
    byRole,
    deactivated: rows.reduce((sum, row) => sum + Number(row.deactivated ?? 0), 0),
  };
}

async function pendingInQueue(user: AuthUser): Promise<number> {
  const query = db("requisitions as r");
  roleQueue(query, user);
  return countOf(query);
}

export async function operations(
  user: AuthUser,
  now: Date = new Date(),
): Promise<OperationsDashboardDto> {
  const today = todayString(now);
  const [vehicles, activeDrivers, allocations, pendingRequisitions, unread, accounts] =
    await Promise.all([
      vehicleCounts(),
      countOf(db("drivers").where({ status: "Active" })),
      todaysAllocations(today),
      pendingInQueue(user),
      unreadCount(user),
      user.role === "SuperAdmin" ? accountsOverview() : Promise.resolve(undefined),
    ]);
  return {
    ...vehicles,
    activeDrivers,
    todaysAllocations: allocations,
    pendingRequisitions,
    unreadNotifications: unread.count,
    ...(accounts ? { accounts } : {}),
  };
}

// --- applicant (Applicant, Department Head: their own requisitions only) --------------------------

export interface ApplicantDashboardDto {
  /** Every requisition of the caller, drafts included. */
  total: number;
  byStatus: Record<ApplicationStatus, number>;
  /** The caller's trips by status (drafts' trips count as Pending, as on the current dashboard). */
  tripCounts: Record<TripStatus, number>;
  /** Completed trips of mileage-eligible requisitions that still have no mileage entry. */
  pendingMileage: number;
  recent: RequisitionDto[];
}

export async function applicant(user: AuthUser): Promise<ApplicantDashboardDto> {
  const [statusRows, tripRows, pendingMileage, recentRows] = await Promise.all([
    groupedCounts(db("requisitions").where({ requester_id: user.id }), "status"),
    groupedCounts(
      db("trips as t")
        .join("requisitions as r", "r.id", "t.requisition_id")
        .where("r.requester_id", user.id),
      "t.status",
    ),
    countOf(
      db("trips as t")
        .join("requisitions as r", "r.id", "t.requisition_id")
        .join("allocations as a", "a.trip_id", "t.id")
        .leftJoin("mileage_entries as m", "m.trip_id", "t.id")
        .where("r.requester_id", user.id)
        .where("t.status", "Completed")
        .whereNull("m.id")
        .where("r.requisition_type", "Personal")
        .whereIn("r.applicant_profile", ELIGIBLE_PROFILES),
    ),
    listRequisitionRowsByRequester(user.id, db, RECENT_REQUISITIONS),
  ]);

  const byStatus = zeroFilled(APPLICATION_STATUSES, statusRows);
  const parts = await loadParts(recentRows, db);
  return {
    total: Object.values(byStatus).reduce((sum, n) => sum + n, 0),
    byStatus,
    tripCounts: zeroFilled(TRIP_STATUSES, tripRows),
    pendingMileage,
    recent: parts.map((part) => toRequisitionDto(part, viewerOf(user))),
  };
}
