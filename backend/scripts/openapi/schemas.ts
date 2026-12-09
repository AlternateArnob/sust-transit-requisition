import {
  APPLICANT_PROFILES,
  APPLICATION_STATUSES,
  DRIVER_DESIGNATIONS,
  DRIVER_STATUSES,
  NOTIFICATION_LINK_TYPES,
  NOTIFICATION_TYPES,
  OFF_DAY_TYPES,
  REQUESTED_VEHICLE_CATEGORIES,
  REQUISITION_TYPES,
  TRIP_STATUSES,
  USER_ROLES,
  VEHICLE_CATEGORIES,
  VEHICLE_OPERATIONAL_STATUSES,
  WEEKDAYS,
} from "../../src/config/constants.js";

// Response schemas of the API (Part 1 §12). Request schemas are generated from the Zod schemas
// in `src/modules/**`, so they cannot drift; these describe what the server sends back.

type Json = Record<string, unknown>;

const str: Json = { type: "string" };
const bool: Json = { type: "boolean" };
const int: Json = { type: "integer" };
const num: Json = { type: "number" };
const uuid: Json = { type: "string", format: "uuid" };
const dateTime: Json = { type: "string", format: "date-time" };
const date: Json = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const time: Json = { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" };
const oneOf = (values: readonly string[]): Json => ({ type: "string", enum: [...values] });
const arr = (items: Json): Json => ({ type: "array", items });
export const ref = (name: string): Json => ({ $ref: `#/components/schemas/${name}` });

/** An object; `required` lists the keys that are always present (the rest are left out when empty). */
const obj = (properties: Record<string, Json>, required: string[] = []): Json => ({
  type: "object",
  properties,
  ...(required.length > 0 ? { required } : {}),
});
/** An object whose exact fields this document does not pin down. */
const looseObject = (properties: Record<string, Json> = {}, required: string[] = []): Json => ({
  ...obj(properties, required),
  additionalProperties: true,
});

const page = (item: Json): Json =>
  obj({ data: arr(item), meta: ref("PageMeta") }, ["data", "meta"]);
const list = (item: Json): Json => obj({ data: arr(item) }, ["data"]);

const statusCounts = (keys: readonly string[]): Json =>
  obj(Object.fromEntries(keys.map((key) => [key, int])), [...keys]);

export const componentSchemas: Record<string, Json> = {
  Error: obj(
    {
      error: obj(
        {
          code: str,
          message: str,
          details: {
            description: "Field errors for VALIDATION_ERROR, or extra data for other codes.",
          },
          requestId: str,
        },
        ["code", "message", "requestId"],
      ),
    },
    ["error"],
  ),
  PageMeta: obj({ page: int, pageSize: int, total: int }, ["page", "pageSize", "total"]),
  Health: obj({ status: oneOf(["ok", "error"]), db: oneOf(["up", "down"]), time: dateTime }, [
    "status",
    "db",
    "time",
  ]),
  Version: looseObject({ version: str }),
  CleanupResult: obj(
    {
      task: oneOf(["all", "auth", "files"]),
      auth: obj({ otpChallenges: int, refreshTokens: int, importBatches: int }, [
        "otpChallenges",
        "refreshTokens",
        "importBatches",
      ]),
      files: obj({ deletedRows: int, deletedStrayFiles: int }, [
        "deletedRows",
        "deletedStrayFiles",
      ]),
      durationMs: int,
    },
    ["task", "durationMs"],
  ),

  PublicUser: obj(
    {
      id: uuid,
      email: str,
      role: oneOf(USER_ROLES),
      applicantProfile: oneOf(APPLICANT_PROFILES),
      fullName: str,
      mobile: str,
      studentRegNumber: str,
      department: str,
      office: str,
      designation: str,
      headOfDepartment: str,
      headOfOffice: str,
      identityFromDirectory: {
        type: "boolean",
        description:
          "Present (true) when name, type, department, office, designation and registration number come from the university records and are read-only.",
      },
      hasSignature: bool,
      signatureUrl: str,
      isVerified: bool,
      isActive: bool,
      createdAt: dateTime,
    },
    ["id", "email", "role", "hasSignature", "isVerified", "isActive", "createdAt"],
  ),
  MeResponse: {
    allOf: [
      ref("PublicUser"),
      obj({
        nextStep: { type: "string", description: "Present only while onboarding is incomplete." },
      }),
    ],
  },
  LoginSession: obj({ accessToken: str, expiresIn: int, user: ref("PublicUser") }, [
    "accessToken",
    "expiresIn",
    "user",
  ]),
  OtpDispatch: obj({ email: str, otpExpiresAt: dateTime, resendAvailableAt: dateTime }, [
    "email",
    "otpExpiresAt",
    "resendAvailableAt",
  ]),
  LoginOtpRequired: {
    allOf: [ref("OtpDispatch"), obj({ nextStep: { const: "otp" } }, ["nextStep"])],
  },
  LoginPasswordChange: obj(
    {
      nextStep: { const: "profile-setup" },
      onboardingToken: str,
      user: ref("PublicUser"),
    },
    ["nextStep", "onboardingToken", "user"],
  ),
  OnboardingSession: obj({ onboardingToken: str, user: ref("PublicUser") }, [
    "onboardingToken",
    "user",
  ]),
  DirectoryList: list(str),

  DirectoryUnit: obj(
    {
      id: int,
      kind: oneOf(["Department", "Office"]),
      name: str,
      shortCode: str,
      school: str,
      isActive: bool,
    },
    ["id", "kind", "name", "isActive"],
  ),
  DirectoryUnitList: list(ref("DirectoryUnit")),
  Designation: obj({ id: int, name: str, isActive: bool }, ["id", "name", "isActive"]),
  DesignationList: list(ref("Designation")),
  DirectoryPerson: obj(
    {
      id: uuid,
      email: str,
      fullName: str,
      profile: {
        ...oneOf(APPLICANT_PROFILES),
        description: "`Officer` is shown to people as Staff/Officer.",
      },
      department: obj({ id: int, name: str }, ["id", "name"]),
      office: obj({ id: int, name: str }, ["id", "name"]),
      designation: obj({ id: int, name: str }, ["id", "name"]),
      registrationNumber: str,
      mobile: str,
      isActive: bool,
      hasAccount: { type: "boolean", description: "True once the person has registered." },
    },
    ["id", "email", "fullName", "profile", "isActive", "hasAccount"],
  ),
  DirectoryPersonPage: page(ref("DirectoryPerson")),
  DirectoryAuthority: obj(
    {
      id: uuid,
      type: { type: "string", enum: ["DepartmentHead", "OfficeHead"] },
      person: obj({ id: uuid, fullName: str, email: str }, ["id", "fullName", "email"]),
      unit: obj({ id: int, name: str, kind: oneOf(["Department", "Office"]) }, [
        "id",
        "name",
        "kind",
      ]),
      isActive: bool,
      createdAt: str,
      createdBy: { ...str, description: "Email of the Super Admin who assigned it." },
      revokedAt: str,
      revokedBy: { ...str, description: "Email of the Super Admin who ended it." },
    },
    ["id", "type", "person", "unit", "isActive", "createdAt"],
  ),
  DirectoryAuthorityPage: page(ref("DirectoryAuthority")),
  DirectoryPersonAccess: obj(
    {
      deactivated: {
        type: "boolean",
        description: "False when the call (without `confirm`) only reported what would happen.",
      },
      person: ref("DirectoryPerson"),
      hasAccount: bool,
      authorities: arr(
        obj(
          {
            id: uuid,
            type: { type: "string", enum: ["DepartmentHead", "OfficeHead"] },
            unit: obj({ id: int, name: str }, ["id", "name"]),
          },
          ["id", "type", "unit"],
        ),
      ),
      waitingRequisitions: obj(
        {
          total: int,
          sample: arr(obj({ id: str, department: str }, ["id"])),
        },
        ["total", "sample"],
      ),
    },
    ["deactivated", "person", "hasAccount", "authorities", "waitingRequisitions"],
  ),
  UserAccessReport: obj(
    {
      deactivated: {
        type: "boolean",
        description: "False when the call (without `confirm`) only reported what would happen.",
      },
      user: ref("PublicUser"),
      authorities: arr(
        obj(
          {
            id: uuid,
            type: { type: "string", enum: ["DepartmentHead", "OfficeHead"] },
            unit: obj({ id: int, name: str }, ["id", "name"]),
          },
          ["id", "type", "unit"],
        ),
      ),
      waitingRequisitions: obj(
        { total: int, sample: arr(obj({ id: str, department: str }, ["id"])) },
        ["total", "sample"],
      ),
    },
    ["deactivated", "user", "authorities", "waitingRequisitions"],
  ),
  UserDeleteResult: obj({ outcome: oneOf(["deleted", "erased"]) }, ["outcome"]),
  DirectoryAccountReset: obj({ person: ref("DirectoryPerson"), accountReset: bool }, [
    "person",
    "accountReset",
  ]),
  DirectoryImportIssue: obj({ code: str, message: str }, ["code", "message"]),
  DirectoryImportRow: obj(
    {
      line: { ...int, description: "Line of the file; the header is line 1." },
      email: str,
      fullName: str,
      status: oneOf(["add", "update", "unchanged", "rejected"]),
      person: {
        type: "object",
        description: "The record as it will be (add, unchanged).",
        properties: {
          fullName: str,
          profile: oneOf(APPLICANT_PROFILES),
          department: str,
          office: str,
          designation: str,
          registrationNumber: str,
          mobile: str,
        },
      },
      changes: {
        type: "array",
        description: "Old and new value of each changed field (update).",
        items: obj({ field: str, from: str, to: str }, ["field"]),
      },
      warnings: { type: "array", items: str },
      error: ref("DirectoryImportIssue"),
    },
    ["line", "email", "fullName", "status"],
  ),
  DirectoryImportPreview: obj(
    {
      batchId: uuid,
      expiresAt: dateTime,
      counts: obj({ total: int, add: int, update: int, unchanged: int, rejected: int }, [
        "total",
        "add",
        "update",
        "unchanged",
        "rejected",
      ]),
      add: list(ref("DirectoryImportRow")),
      update: list(ref("DirectoryImportRow")),
      unchanged: list(ref("DirectoryImportRow")),
      rejected: list(ref("DirectoryImportRow")),
    },
    ["batchId", "expiresAt", "counts", "add", "update", "unchanged", "rejected"],
  ),
  DirectoryImportResult: obj(
    {
      batchId: uuid,
      appliedAt: dateTime,
      counts: obj({ added: int, updated: int, unchanged: int, rejected: int }, [
        "added",
        "updated",
        "unchanged",
        "rejected",
      ]),
      rejected: list(
        obj({ line: int, email: str, error: ref("DirectoryImportIssue") }, [
          "line",
          "email",
          "error",
        ]),
      ),
    },
    ["batchId", "appliedAt", "counts", "rejected"],
  ),

  Driver: obj(
    {
      id: uuid,
      name: str,
      designation: oneOf(DRIVER_DESIGNATIONS),
      phone: str,
      status: oneOf(DRIVER_STATUSES),
      permanentVehicleId: uuid,
    },
    ["id", "name", "designation", "status"],
  ),
  OffDay: obj(
    {
      id: uuid,
      vehicleId: uuid,
      type: oneOf(OFF_DAY_TYPES),
      date,
      weekday: oneOf(WEEKDAYS),
      reason: str,
    },
    ["id", "vehicleId", "type"],
  ),
  Vehicle: obj(
    {
      id: uuid,
      registrationNumber: str,
      category: oneOf(VEHICLE_CATEGORIES),
      fuelType: str,
      operationalStatus: oneOf(VEHICLE_OPERATIONAL_STATUSES),
      availableForRequisition: bool,
      permanentDriverId: uuid,
    },
    ["id", "registrationNumber", "category", "operationalStatus", "availableForRequisition"],
  ),
  VehicleDetail: {
    allOf: [
      ref("Vehicle"),
      obj({ permanentDriver: ref("Driver"), offDays: arr(ref("OffDay")) }, ["offDays"]),
    ],
  },
  TransportSchedule: obj(
    {
      id: uuid,
      vehicleId: uuid,
      schedule: {
        type: "object",
        description: "Weekday (Sun..Sat) -> free-after time HH:mm.",
        propertyNames: { enum: [...WEEKDAYS] },
        additionalProperties: time,
      },
    },
    ["id", "vehicleId", "schedule"],
  ),
  ScheduleLookup: obj(
    {
      date,
      weekday: oneOf(WEEKDAYS),
      data: arr(
        obj(
          {
            vehicleId: uuid,
            registrationNumber: str,
            onOffDay: bool,
            offDayInfo: ref("OffDay"),
            studentTransportFreeAfter: time,
            allocations: arr(
              obj(
                { tripId: uuid, requisitionId: str, startTime: time, endTime: time, purpose: str },
                ["tripId", "requisitionId", "startTime", "endTime", "purpose"],
              ),
            ),
          },
          ["vehicleId", "registrationNumber", "onOffDay", "allocations"],
        ),
      ),
    },
    ["date", "weekday", "data"],
  ),

  Allocation: obj(
    {
      id: uuid,
      vehicleId: uuid,
      vehicleRegistrationNumber: str,
      vehicleCategory: str,
      driverId: uuid,
      driverName: str,
      driverPhone: str,
    },
    ["id", "vehicleId", "vehicleRegistrationNumber", "vehicleCategory"],
  ),
  Trip: obj(
    {
      id: uuid,
      date,
      startTime: time,
      endTime: time,
      vehicleCategory: oneOf(REQUESTED_VEHICLE_CATEGORIES),
      route: str,
      stoppageSequence: arr(str),
      passengerGroups: arr(str),
      status: oneOf(TRIP_STATUSES),
      rejectionReason: str,
      rejectionRemarks: str,
      allocation: ref("Allocation"),
    },
    ["id", "date", "startTime", "endTime", "vehicleCategory", "route", "status"],
  ),
  MileageStatus: obj(
    {
      kind: oneOf(["not-applicable", "not-ready", "awaiting", "recorded"]),
      distanceKm: num,
    },
    ["kind"],
  ),
  Requisition: obj(
    {
      id: { type: "string", description: "Application number, e.g. TRS-2026-001." },
      requesterId: uuid,
      requesterName: str,
      applicantProfile: oneOf(APPLICANT_PROFILES),
      department: str,
      contactNumber: str,
      requisitionType: oneOf(REQUISITION_TYPES),
      purpose: str,
      startDate: { type: "string", description: "YYYY-MM-DD, empty while a draft has no trips." },
      endDate: { type: "string" },
      scheduleType: { const: "Single" },
      status: oneOf(APPLICATION_STATUSES),
      requesterDesignation: {
        ...str,
        description: "The requester's designation as recorded when the application was submitted.",
      },
      requesterSignatureUrl: {
        ...str,
        description: "The requester's signature as saved on the application when it was submitted.",
      },
      recommenderId: uuid,
      recommenderName: str,
      recommenderMessage: str,
      recommenderDesignation: {
        ...str,
        description: "The head as recorded when they recommended, not as the directory says now.",
      },
      recommenderDepartment: { ...str, description: "The unit the head acted for." },
      recommenderSignatureUrl: { ...str },
      recommendedAt: dateTime,
      awaitingAuthority: {
        type: "boolean",
        const: true,
        description:
          'Present while it waits for a recommendation but no one holds an active authority on its unit ("Waiting for authority assignment").',
      },
      transportOfficeRemarks: str,
      sendBackNote: str,
      sentBackBy: str,
      sentBackAt: dateTime,
      resubmittedAt: dateTime,
      supportingDocumentName: str,
      supportingDocumentUrl: str,
      createdAt: dateTime,
      trips: arr(ref("Trip")),
      mileageStatus: ref("MileageStatus"),
    },
    [
      "id",
      "requesterId",
      "requesterName",
      "requisitionType",
      "purpose",
      "startDate",
      "endDate",
      "scheduleType",
      "status",
      "createdAt",
      "trips",
      "mileageStatus",
    ],
  ),
  RequisitionDetail: {
    allOf: [
      ref("Requisition"),
      obj(
        {
          mileageEntries: arr(looseObject({ tripId: uuid, distanceKm: num, recordedAt: dateTime })),
          slips: looseObject({
            confirmationSlips: arr(looseObject({ id: uuid, generatedAt: dateTime })),
            dutySlips: arr(
              looseObject({
                id: uuid,
                driverId: uuid,
                driverName: str,
                generatedAt: dateTime,
                superseded: bool,
              }),
            ),
          }),
        },
        ["mileageEntries", "slips"],
      ),
    ],
  },
  RequisitionList: list(ref("Requisition")),
  VehicleOption: obj(
    {
      vehicle: ref("VehicleDetail"),
      eligible: bool,
      blockers: arr(str),
      warnings: arr(str),
    },
    ["vehicle", "eligible", "blockers", "warnings"],
  ),
  VehicleOptionList: list(ref("VehicleOption")),
  AssignResult: obj({ requisition: ref("Requisition"), warnings: arr(str) }, [
    "requisition",
    "warnings",
  ]),
  Slip: looseObject({}),
  MileageList: looseObject({ data: arr(looseObject()) }, ["data"]),

  Notification: obj(
    {
      id: uuid,
      type: oneOf(NOTIFICATION_TYPES),
      message: str,
      timestamp: dateTime,
      linkType: oneOf(NOTIFICATION_LINK_TYPES),
      linkId: str,
      recipientUserId: uuid,
      isRead: bool,
    },
    ["id", "type", "message", "timestamp", "linkType", "linkId", "recipientUserId", "isRead"],
  ),
  UnreadCount: obj({ count: int, recommendationsCount: int }, ["count", "recommendationsCount"]),
  AuditLog: obj(
    {
      id: { type: "string", pattern: "^\\d+$" },
      actorUserId: { type: ["string", "null"] },
      actorRole: { type: ["string", "null"] },
      action: str,
      entityType: str,
      entityId: str,
      before: {},
      after: {},
      ip: { type: ["string", "null"] },
      requestId: { type: ["string", "null"] },
      createdAt: dateTime,
    },
    ["id", "action", "entityType", "entityId", "createdAt"],
  ),

  OperationsDashboard: obj(
    {
      totalVehicles: int,
      activeVehicles: int,
      underMaintenance: int,
      activeDrivers: int,
      todaysAllocations: arr(
        looseObject(
          {
            id: uuid,
            requisitionId: str,
            tripId: uuid,
            vehicleId: uuid,
            vehicleRegistrationNumber: str,
            vehicleCategory: str,
            driverId: uuid,
            driverName: str,
            date,
            startTime: time,
            endTime: time,
            requesterName: str,
            purpose: str,
            requestedVehicleCategory: str,
          },
          ["id", "tripId", "vehicleId", "date", "startTime", "endTime"],
        ),
      ),
      pendingRequisitions: int,
      unreadNotifications: int,
      accounts: obj({ total: int, byRole: looseObject(), deactivated: int }),
    },
    [
      "totalVehicles",
      "activeVehicles",
      "underMaintenance",
      "activeDrivers",
      "todaysAllocations",
      "pendingRequisitions",
      "unreadNotifications",
    ],
  ),
  ApplicantDashboard: obj(
    {
      total: int,
      byStatus: statusCounts(APPLICATION_STATUSES),
      tripCounts: statusCounts(TRIP_STATUSES),
      pendingMileage: int,
      recent: arr(ref("Requisition")),
    },
    ["total", "byStatus", "tripCounts", "pendingMileage", "recent"],
  ),

  // Paged and wrapped lists, named so operations can point at them.
  UserPage: page(ref("PublicUser")),
  NotificationPage: page(ref("Notification")),
  AuditLogPage: page(ref("AuditLog")),
  AdminRequisitionPage: page(ref("Requisition")),
  DriverList: list(ref("Driver")),
  VehicleList: list(ref("Vehicle")),
  OffDayList: list(ref("OffDay")),
  TransportScheduleList: list(ref("TransportSchedule")),
};
