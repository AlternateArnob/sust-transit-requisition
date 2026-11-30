import { readFileSync } from "node:fs";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import SwaggerParser from "@apidevtools/swagger-parser";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { buildDocument } from "../../scripts/generate-openapi.js";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { apiRouter } from "../../src/routes.js";
import { db, truncateAll } from "../helpers/db.js";
import { createVehicle } from "../helpers/factories.js";
import {
  createOnboardedUser,
  createStaff,
  officialTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { listRoutes } from "../helpers/routes.js";
import { bearer, createUserWithPassword, PASSWORD } from "../helpers/session.js";
import { approvedRequisition, post as postAs } from "../helpers/workflow.js";

// Part 2 Step 22: docs/openapi.yaml must be valid, must describe every route, and must match what
// the server really sends.

const BASE = env.API_BASE_PATH;
const FILE = path.resolve(import.meta.dirname, "../../docs/openapi.yaml");
const app = createApp();
type Row = Record<string, unknown>;

const document = parse(readFileSync(FILE, "utf8")) as {
  paths: Record<string, Record<string, unknown>>;
  components: Record<string, unknown>;
};

/** `GET /users/{id}` and `GET /users/{userId}` are the same route; only parameter names differ. */
const key = (method: string, route: string) =>
  `${method.toUpperCase()} ${route.replace(/\{[^}]+\}/g, "{}")}`;

describe("docs/openapi.yaml", () => {
  it("is a valid OpenAPI 3.1 document", async () => {
    const api = (await SwaggerParser.validate(FILE)) as { openapi: string };
    expect(api.openapi).toMatch(/^3\.1/);
  });

  it("describes every route the server registers, and nothing it does not", () => {
    const registered = new Set(listRoutes(apiRouter).map((r) => key(r.method, r.path)));
    const documented = new Set(
      Object.entries(document.paths).flatMap(([route, methods]) =>
        Object.keys(methods).map((method) => key(method, route)),
      ),
    );

    expect([...registered].filter((r) => !documented.has(r)).sort()).toEqual([]);
    expect([...documented].filter((r) => !registered.has(r)).sort()).toEqual([]);
  });

  it("is up to date with the generator (run `npm run openapi` after changing a schema or route)", () => {
    expect(parse(JSON.stringify(buildDocument()))).toEqual(document);
  });
});

// --- contract: real responses validate against the documented schemas --------------------------

const ajv = new Ajv2020({ strict: false, allErrors: true });
ajv.addSchema({ $id: "api", components: document.components });

/** Asserts that `body` satisfies `#/components/schemas/<name>`, listing every violation. */
function expectMatches(name: string, body: unknown): void {
  const validate = ajv.compile({ $ref: `api#/components/schemas/${name}` });
  const valid = validate(body);
  expect(valid ? [] : validate.errors, `${name}: ${JSON.stringify(body).slice(0, 300)}`).toEqual(
    [],
  );
}

const get = (user: Row, route: string) => request(app).get(`${BASE}${route}`).set(bearer(user));

describe("API responses match docs/openapi.yaml", () => {
  beforeAll(() => {
    expect(Object.keys(document.components.schemas as object).length).toBeGreaterThan(20);
  });
  beforeEach(async () => {
    await truncateAll();
    resetRateLimitStores();
  });
  afterAll(() => db.destroy());

  it("meta, login and profile", async () => {
    const health = await request(app).get(`${BASE}/health`);
    expect(health.status).toBe(200);
    expectMatches("Health", health.body);

    const user = await createUserWithPassword({ role: "TransportInCharge" });
    const login = await request(app)
      .post(`${BASE}/auth/login`)
      .send({ email: user.email, password: PASSWORD });
    expect(login.status).toBe(200);
    expectMatches("LoginSession", login.body);

    const me = await get(user, "/me");
    expect(me.status).toBe(200);
    expectMatches("MeResponse", me.body);
  });

  it("errors use the documented format", async () => {
    const missing = await request(app).get(`${BASE}/nowhere`);
    expect(missing.status).toBe(404);
    expectMatches("Error", missing.body);

    const user = await createOnboardedUser("Teacher");
    const invalid = await request(app)
      .post(`${BASE}/requisitions`)
      .set(bearer(user))
      .send({ mode: "nope" });
    expect(invalid.status).toBe(422);
    expectMatches("Error", invalid.body);
    expect(invalid.body.error.details).toEqual(expect.any(Array));

    const anonymous = await request(app).get(`${BASE}/requisitions/mine`);
    expect(anonymous.status).toBe(401);
    expectMatches("Error", anonymous.body);
  });

  it("requisitions: create, list, detail with allocation, admin views", async () => {
    const applicant = await createOnboardedUser("Teacher");
    const created = await request(app)
      .post(`${BASE}/requisitions`)
      .set(bearer(applicant))
      .send(submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] }));
    expect(created.status).toBe(201);
    expectMatches("Requisition", created.body);

    const mine = await get(applicant, "/requisitions/mine");
    expectMatches("RequisitionList", mine.body);

    const approved = await approvedRequisition(1);
    const detail = await get(approved.tic, `/admin/requisitions/${approved.id}`);
    expect(detail.status).toBe(200);
    expectMatches("RequisitionDetail", detail.body);
    expect(detail.body.trips[0].allocation).toBeDefined();

    const queue = await get(approved.ta, "/admin/requisitions?tab=all");
    expectMatches("AdminRequisitionPage", queue.body);

    const options = await get(approved.tic, `/trips/${approved.tripIds[0]}/vehicle-options`);
    expect(options.status).toBe(200);
    expectMatches("VehicleOptionList", options.body);

    const trip = await postAs(approved.tic, `/trips/${approved.tripIds[0]}/complete`);
    expect(trip.status).toBe(200);
    expectMatches("Requisition", trip.body);
  });

  it("fleet, notifications, dashboards and audit log", async () => {
    const admin = await createStaff("SuperAdmin");
    const vehicle = await createVehicle({ operational_status: "Active" });

    const vehicles = await get(admin, "/vehicles");
    expectMatches("VehicleList", vehicles.body);
    const one = await get(admin, `/vehicles/${vehicle.id}`);
    expectMatches("VehicleDetail", one.body);

    const users = await get(admin, "/users");
    expectMatches("UserPage", users.body);

    const approved = await approvedRequisition(1);
    expectMatches("NotificationPage", (await get(approved.applicant, "/notifications")).body);
    expectMatches(
      "UnreadCount",
      (await get(approved.applicant, "/notifications/unread-count")).body,
    );
    expectMatches(
      "ApplicantDashboard",
      (await get(approved.applicant, "/dashboard/applicant")).body,
    );
    expectMatches("OperationsDashboard", (await get(admin, "/dashboard/operations")).body);
    expectMatches("AuditLogPage", (await get(admin, "/audit-logs")).body);
    expectMatches("ScheduleLookup", (await get(admin, "/schedule/lookup?date=2031-03-04")).body);
  });
});
