import { randomUUID } from "node:crypto";
import express, { type RequestHandler, type Router } from "express";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";
import {
  cleanupLimiter,
  loginLimiter,
  otpLimiter,
  registerLimiter,
  resetRateLimitStores,
  sessionLimiter,
} from "../../src/middleware/rateLimit.js";
import { authRouter } from "../../src/modules/auth/auth.routes.js";
import { internalRouter } from "../../src/modules/maintenance/maintenance.routes.js";
import { apiRouter } from "../../src/routes.js";
import { db, listAppTables, truncateAll } from "../helpers/db.js";
import {
  createDirectoryPerson,
  createDriver,
  createOffDay,
  createScheduleEntry,
  createVehicle,
} from "../helpers/factories.js";
import { resetUploads, tinyPdf } from "../helpers/files.js";
import { createHead, createOnboardedUser, draftBody } from "../helpers/requisitions.js";
import { listRoutes } from "../helpers/routes.js";
import { bearer } from "../helpers/session.js";
import { approvedRequisition } from "../helpers/workflow.js";

// Part 2 Step 24.2, security review: "IDOR tests for every :id route" and "rate limits on all auth
// routes". Every route that takes an id in its path is attacked below by somebody who must not
// reach it; the request has to be refused and must change nothing in the database.

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

interface Ctx {
  /** The requisition's application number, and the first of its trips. */
  id: string;
  tripId: string;
  vehicleId: string;
  driverId: string;
  offDayId: string;
  notificationId: string;
  userId: string;
  unitId: string;
  designationId: string;
  personId: string;
  authorityId: string;
  importBatchId: string;
}

interface Attack {
  method: "get" | "post" | "put" | "patch" | "delete";
  /** The route as the OpenAPI file writes it, so the coverage guard can match it. */
  route: string;
  path: (ctx: Ctx) => string;
  body?: (ctx: Ctx) => object;
}

const attack = (
  method: Attack["method"],
  route: string,
  path: (ctx: Ctx) => string,
  body?: (ctx: Ctx) => object,
): Attack => ({
  method,
  route: `${method.toUpperCase()} ${route}`,
  path,
  ...(body ? { body } : {}),
});

/** Routes about a requisition: refused for an outsider, whatever the outsider's role. */
const REQUISITION_ATTACKS: Attack[] = [
  attack("get", "/requisitions/{id}", (c) => `/requisitions/${c.id}`),
  attack(
    "put",
    "/requisitions/{id}",
    (c) => `/requisitions/${c.id}`,
    () => draftBody(),
  ),
  attack(
    "post",
    "/requisitions/{id}/submit",
    (c) => `/requisitions/${c.id}/submit`,
    () => ({}),
  ),
  attack("delete", "/requisitions/{id}", (c) => `/requisitions/${c.id}`),
  attack(
    "post",
    "/requisitions/{id}/supporting-document",
    (c) => `/requisitions/${c.id}/supporting-document`,
  ),
  attack(
    "get",
    "/requisitions/{id}/confirmation-slip",
    (c) => `/requisitions/${c.id}/confirmation-slip`,
  ),
  attack("get", "/requisitions/{id}/duty-slips", (c) => `/requisitions/${c.id}/duty-slips`),
  attack(
    "post",
    "/requisitions/{id}/duty-slips",
    (c) => `/requisitions/${c.id}/duty-slips`,
    (c) => ({
      driverIds: [c.driverId],
    }),
  ),
  attack(
    "get",
    "/requisitions/{id}/duty-slips/{driverId}/data",
    (c) => `/requisitions/${c.id}/duty-slips/${c.driverId}/data`,
  ),
  attack(
    "post",
    "/requisitions/{id}/recommend",
    (c) => `/requisitions/${c.id}/recommend`,
    () => ({}),
  ),
  attack(
    "post",
    "/requisitions/{id}/reject",
    (c) => `/requisitions/${c.id}/reject`,
    () => ({
      reason: "Other",
      remarks: "no",
    }),
  ),
  attack(
    "post",
    "/requisitions/{id}/send-back-to-applicant",
    (c) => `/requisitions/${c.id}/send-back-to-applicant`,
    () => ({ remarks: "fix it", note: "fix it" }),
  ),
  attack(
    "put",
    "/requisitions/{id}/resubmit",
    (c) => `/requisitions/${c.id}/resubmit`,
    () => draftBody(),
  ),
  attack(
    "post",
    "/requisitions/{id}/forward",
    (c) => `/requisitions/${c.id}/forward`,
    () => ({}),
  ),
  attack(
    "post",
    "/requisitions/{id}/send-back-to-in-charge",
    (c) => `/requisitions/${c.id}/send-back-to-in-charge`,
    () => ({ remarks: "fix it" }),
  ),
  attack("get", "/admin/requisitions/{id}", (c) => `/admin/requisitions/${c.id}`),
];

/** Routes that only the Transport Office or a Super Admin may use: an applicant is always refused. */
const STAFF_ATTACKS: Attack[] = [
  attack("get", "/trips/{tripId}/vehicle-options", (c) => `/trips/${c.tripId}/vehicle-options`),
  attack(
    "put",
    "/trips/{tripId}/allocation",
    (c) => `/trips/${c.tripId}/allocation`,
    (c) => ({
      vehicleId: c.vehicleId,
    }),
  ),
  attack("delete", "/trips/{tripId}/allocation", (c) => `/trips/${c.tripId}/allocation`),
  attack(
    "post",
    "/trips/{tripId}/approve",
    (c) => `/trips/${c.tripId}/approve`,
    () => ({}),
  ),
  attack(
    "post",
    "/trips/{tripId}/reject",
    (c) => `/trips/${c.tripId}/reject`,
    () => ({ remarks: "no" }),
  ),
  attack(
    "post",
    "/trips/{tripId}/reset-decision",
    (c) => `/trips/${c.tripId}/reset-decision`,
    () => ({}),
  ),
  attack(
    "post",
    "/trips/{tripId}/complete",
    (c) => `/trips/${c.tripId}/complete`,
    () => ({}),
  ),
  attack(
    "post",
    "/trips/{tripId}/mileage",
    (c) => `/trips/${c.tripId}/mileage`,
    () => ({
      startMeter: 100,
      endMeter: 120,
    }),
  ),
  attack(
    "patch",
    "/drivers/{id}",
    (c) => `/drivers/${c.driverId}`,
    () => ({ name: "Hijacked" }),
  ),
  attack("post", "/drivers/{id}/deactivate", (c) => `/drivers/${c.driverId}/deactivate`),
  attack("post", "/drivers/{id}/activate", (c) => `/drivers/${c.driverId}/activate`),
  attack("delete", "/drivers/{id}", (c) => `/drivers/${c.driverId}`),
  attack("get", "/vehicles/{id}", (c) => `/vehicles/${c.vehicleId}`),
  attack(
    "patch",
    "/vehicles/{id}",
    (c) => `/vehicles/${c.vehicleId}`,
    () => ({
      operationalStatus: "Out-of-Service",
    }),
  ),
  attack("delete", "/vehicles/{id}", (c) => `/vehicles/${c.vehicleId}`),
  attack(
    "patch",
    "/off-days/{id}",
    (c) => `/off-days/${c.offDayId}`,
    () => ({ reason: "changed" }),
  ),
  attack("delete", "/off-days/{id}", (c) => `/off-days/${c.offDayId}`),
  attack(
    "put",
    "/transport-schedule/{vehicleId}",
    (c) => `/transport-schedule/${c.vehicleId}`,
    () => ({
      schedule: { Sun: "10:00" },
    }),
  ),
  attack("delete", "/transport-schedule/{vehicleId}", (c) => `/transport-schedule/${c.vehicleId}`),
];

/** Super Admin only. */
const SUPER_ADMIN_ATTACKS: Attack[] = [
  attack(
    "patch",
    "/users/{id}",
    (c) => `/users/${c.userId}`,
    () => ({ role: "SuperAdmin" }),
  ),
  attack(
    "delete",
    "/users/{id}",
    (c) => `/users/${c.userId}`,
    () => ({ email: "someone@sust.edu" }),
  ),
  attack(
    "post",
    "/users/{id}/deactivate",
    (c) => `/users/${c.userId}/deactivate`,
    () => ({ confirm: true }),
  ),
  attack("post", "/users/{id}/activate", (c) => `/users/${c.userId}/activate`),
  attack(
    "post",
    "/directory/people/{id}/account",
    (c) => `/directory/people/${c.personId}/account`,
    () => ({ password: "whatever-password-1" }),
  ),
  attack(
    "patch",
    "/directory/units/{id}",
    (c) => `/directory/units/${c.unitId}`,
    () => ({
      name: "Hijacked",
    }),
  ),
  attack(
    "patch",
    "/directory/designations/{id}",
    (c) => `/directory/designations/${c.designationId}`,
    () => ({ name: "Hijacked" }),
  ),
  attack("delete", "/directory/units/{id}", (c) => `/directory/units/${c.unitId}`),
  attack(
    "delete",
    "/directory/designations/{id}",
    (c) => `/directory/designations/${c.designationId}`,
  ),
  attack("get", "/directory/people/{id}", (c) => `/directory/people/${c.personId}`),
  attack(
    "patch",
    "/directory/people/{id}",
    (c) => `/directory/people/${c.personId}`,
    () => ({
      fullName: "Hijacked",
    }),
  ),
  attack(
    "post",
    "/directory/people/{id}/deactivate",
    (c) => `/directory/people/${c.personId}/deactivate`,
    () => ({ confirm: true }),
  ),
  attack(
    "post",
    "/directory/people/{id}/reactivate",
    (c) => `/directory/people/${c.personId}/reactivate`,
  ),
  attack(
    "post",
    "/directory/people/{id}/reset-account",
    (c) => `/directory/people/${c.personId}/reset-account`,
    () => ({ fullName: "Hijacked" }),
  ),
  attack(
    "post",
    "/directory/authorities/{id}/revoke",
    (c) => `/directory/authorities/${c.authorityId}/revoke`,
  ),
  attack(
    "post",
    "/directory/import/{batchId}/confirm",
    (c) => `/directory/import/${c.importBatchId}/confirm`,
  ),
];

/** Somebody else's notification. */
const NOTIFICATION_ATTACKS: Attack[] = [
  attack("post", "/notifications/{id}/read", (c) => `/notifications/${c.notificationId}/read`),
];

/** Routes whose access rules have their own, finer tests; the guard below needs the reason. */
const COVERED_ELSEWHERE: Record<string, string> = {};

const ALL_ATTACKS = [
  ...REQUISITION_ATTACKS,
  ...STAFF_ATTACKS,
  ...SUPER_ADMIN_ATTACKS,
  ...NOTIFICATION_ATTACKS,
];

/** Every table that holds application data, except the ones a refused request may still log into. */
const LOG_TABLES = new Set(["audit_logs", "idempotency_keys", "otp_challenges", "refresh_tokens"]);

async function snapshot(): Promise<string> {
  const tables = (await listAppTables()).filter((table) => !LOG_TABLES.has(table));
  const parts: string[] = [];
  for (const table of tables) {
    parts.push(`${table}:${JSON.stringify(await db(table).select("*"))}`);
  }
  return parts.join("\n");
}

async function setup(): Promise<{ ctx: Ctx; victim: Row }> {
  const { applicant: victim, id, tripIds, vehicles } = await approvedRequisition();
  const driver = await createDriver();
  const vehicle = await createVehicle();
  const offDay = await createOffDay(String(vehicle.id), {
    type: "Recurring",
    weekday: "Mon",
    off_date: null,
  });
  await createScheduleEntry(String(vehicle.id), { Sun: "09:00" });
  const person = await createDirectoryPerson();
  const authorityId = randomUUID();
  await db("approval_authorities").insert({
    id: authorityId,
    person_id: person.id,
    authority_type: "DepartmentHead",
    unit_id: person.department_id,
  });
  const importBatchId = randomUUID();
  await db("directory_import_batches").insert({
    id: importBatchId,
    payload: JSON.stringify({ rows: [] }),
    expires_at: new Date(Date.now() + 30 * 60_000),
  });

  const notification = await db("notifications").where({ recipient_user_id: victim.id }).first();
  expect(notification, "the workflow should have notified the applicant").toBeTruthy();
  return {
    victim,
    ctx: {
      id,
      tripId: tripIds[0] as string,
      vehicleId: String(vehicles[0]?.id ?? vehicle.id),
      driverId: String(driver.id),
      offDayId: String(offDay.id),
      notificationId: String(notification.id),
      userId: String(victim.id),
      unitId: String(person.department_id),
      designationId: String(person.designation_id),
      personId: String(person.id),
      authorityId,
      importBatchId,
    },
  };
}

function send(user: Row, a: Attack, ctx: Ctx) {
  const agent = request(app);
  const req = agent[a.method](`${BASE}${a.path(ctx)}`).set(bearer(user));
  if (a.route.endsWith("/supporting-document")) {
    return req.attach("file", tinyPdf(), {
      filename: "letter.pdf",
      contentType: "application/pdf",
    });
  }
  return a.body ? req.send(a.body(ctx)) : req;
}

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
  resetUploads();
});
afterAll(() => db.destroy());

describe("every route with an id in its path is attacked below", () => {
  it("has an attack or a documented reason for each of them", () => {
    const routes = listRoutes(apiRouter)
      .filter((route) => route.path.includes("{"))
      // `GET /files/:id` is the one route with its own, larger matrix (filesAccess.test.ts).
      .filter((route) => !route.path.startsWith("/files/"))
      .map((route) => `${route.method} ${route.path}`);
    const known = new Set([...ALL_ATTACKS.map((a) => a.route), ...Object.keys(COVERED_ELSEWHERE)]);
    // A new `:id` route fails here until somebody decides how it is protected and tests it.
    expect(routes.filter((route) => !known.has(route))).toEqual([]);
    expect(
      [...known].filter((route) => !routes.includes(route) && !(route in COVERED_ELSEWHERE)),
    ).toEqual([]);
  });
});

describe("a stranger cannot reach another applicant's records by id", () => {
  it.each(
    [...REQUISITION_ATTACKS, ...STAFF_ATTACKS, ...SUPER_ADMIN_ATTACKS, ...NOTIFICATION_ATTACKS].map(
      (a) => [a.route, a] as const,
    ),
  )("%s", async (_route, a) => {
    const { ctx } = await setup();
    const stranger = await createOnboardedUser("Student");
    const before = await snapshot();
    const res = await send(stranger, a, ctx);
    expect([403, 404], `${a.route} answered ${res.status}`).toContain(res.status);
    expect(await snapshot()).toBe(before);
  });
});

describe("a Department Head outside the department cannot reach the requisition", () => {
  it.each(REQUISITION_ATTACKS.map((a) => [a.route, a] as const))("%s", async (_route, a) => {
    const { ctx } = await setup();
    const head = await createHead({ department: "Department Of Somewhere Else" });
    const before = await snapshot();
    const res = await send(head, a, ctx);
    // Heads may legitimately open the slip routes of their own department, never another's.
    expect([403, 404], `${a.route} answered ${res.status}`).toContain(res.status);
    expect(await snapshot()).toBe(before);
  });
});

describe("a refusal does not reveal whether the requisition exists", () => {
  const visible = REQUISITION_ATTACKS.filter((a) =>
    [
      "GET /requisitions/{id}",
      "PUT /requisitions/{id}",
      "POST /requisitions/{id}/submit",
      "DELETE /requisitions/{id}",
      "POST /requisitions/{id}/supporting-document",
      "GET /requisitions/{id}/confirmation-slip",
    ].includes(a.route),
  );

  it.each(visible.map((a) => [a.route, a] as const))("%s", async (_route, a) => {
    const { ctx } = await setup();
    const stranger = await createOnboardedUser("Student");
    const real = await send(stranger, a, ctx);
    const missing = await send(stranger, a, { ...ctx, id: "TRS-2031-999" });
    expect(real.status).toBe(404);
    expect(real.status).toBe(missing.status);
    expect(real.body.error.code).toBe(missing.body.error.code);
  });
});

describe("the owner is not locked out by the same checks", () => {
  it("still reads and downloads their own requisition", async () => {
    const { ctx, victim } = await setup();
    expect((await send(victim, REQUISITION_ATTACKS[0] as Attack, ctx)).status).toBe(200);
    const slip = REQUISITION_ATTACKS.find((a) => a.route.endsWith("/confirmation-slip")) as Attack;
    expect((await send(victim, slip, ctx)).status).toBe(200);
  });

  it("refuses a draft's owner nothing and a draft's stranger everything", async () => {
    const owner = await createOnboardedUser();
    const stranger = await createOnboardedUser("Student");
    const draft = await request(app)
      .post(`${BASE}/requisitions`)
      .set(bearer(owner))
      .send(draftBody());
    expect(draft.status).toBe(201);
    const id = draft.body.id as string;
    expect((await request(app).get(`${BASE}/requisitions/${id}`).set(bearer(owner))).status).toBe(
      200,
    );
    const before = await snapshot();
    for (const res of [
      await request(app).get(`${BASE}/requisitions/${id}`).set(bearer(stranger)),
      await request(app).put(`${BASE}/requisitions/${id}`).set(bearer(stranger)).send(draftBody()),
      await request(app).post(`${BASE}/requisitions/${id}/submit`).set(bearer(stranger)).send({}),
      await request(app).delete(`${BASE}/requisitions/${id}`).set(bearer(stranger)),
    ]) {
      expect(res.status).toBe(404);
    }
    expect(await snapshot()).toBe(before);
  });
});

describe("a malformed or unknown id is a clean 4xx, never a 500", () => {
  it.each([
    ["get", "/requisitions/not-an-id"],
    ["get", "/requisitions/TRS-2031-1%27%20OR%201=1--"],
    ["get", `/vehicles/${randomUUID()}`],
    ["get", "/vehicles/1%20OR%201=1"],
    ["post", "/notifications/%27%20OR%20%271%27=%271/read"],
    ["delete", `/off-days/${randomUUID()}`],
  ] as const)("%s %s", async (method, path) => {
    const tic = await createOnboardedUser("Teacher", { role: "TransportInCharge" });
    const res = await request(app)[method](`${BASE}${path}`).set(bearer(tic));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

describe("rate limits on the cookie routes and the cleanup endpoint", () => {
  // The global limiter (300 requests a minute) would answer 429 before these per-route limits are
  // reached in a burst, so each limiter is exercised on its own and its wiring is checked below.
  const burst = async (limiter: RequestHandler, limit: number) => {
    const small = express();
    small.use(limiter);
    small.post("/", (_req, res) => res.sendStatus(204));
    small.use(errorHandler);
    for (let i = 0; i < limit; i += 1) expect((await request(small).post("/")).status).toBe(204);
    return request(small).post("/");
  };

  it("sessionLimiter allows 300 calls per IP, then answers the uniform 429", async () => {
    const blocked = await burst(sessionLimiter, 300);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
  }, 60_000);

  it("cleanupLimiter allows 20 calls per IP, then answers 429", async () => {
    expect((await burst(cleanupLimiter, 20)).status).toBe(429);
  });

  const handlersOf = (router: Router, path: string, method: string) => {
    const layer = (
      router as unknown as {
        stack: Array<{
          route?: {
            path: string;
            methods: Record<string, boolean>;
            stack: Array<{ handle: unknown }>;
          };
        }>;
      }
    ).stack.find((l) => l.route?.path === path && l.route.methods[method]);
    return layer?.route?.stack.map((l) => l.handle) ?? [];
  };

  it.each([
    ["/refresh", authRouter, sessionLimiter],
    ["/logout", authRouter, sessionLimiter],
    ["/cleanup", internalRouter, cleanupLimiter],
  ] as const)("%s runs its limiter first", (path, router, limiter) => {
    expect(handlersOf(router, path, "post")[0]).toBe(limiter);
  });

  it("every other auth route has a limiter of its own", () => {
    for (const [path, limiter] of [
      ["/register", registerLimiter],
      ["/otp/verify", otpLimiter],
      ["/otp/resend", otpLimiter],
      ["/login", loginLimiter],
    ] as const) {
      expect(handlersOf(authRouter, path, "post")[0]).toBe(limiter);
    }
  });
});
