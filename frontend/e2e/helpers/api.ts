import { type APIRequestContext, expect, request as playwrightRequest } from "@playwright/test";

import { latestOtpCode } from "./mail.ts";

// Fixtures for the journeys: accounts, fleet and requisitions are made through the API so each
// spec only drives the screens it is about. Everything here uses the public endpoints.

export const API = "http://localhost:4000/api/v1";
export const STAFF_PASSWORD = "Admin@123";
export const USER_PASSWORD = "e2e-chosen-password";
export const DEPARTMENT = "Computer Science and Engineering";

export const STAFF = {
  inCharge: "transport-in-charge@sust.edu",
  administrator: "transport-admin@sust.edu",
  superAdmin: "superadmin@sust.edu",
} as const;

/** 1x1 PNG, enough for a signature. */
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export const unique = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export async function apiContext(): Promise<APIRequestContext> {
  return playwrightRequest.newContext({ baseURL: API });
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function login(
  api: APIRequestContext,
  email: string,
  password: string,
): Promise<string> {
  const response = await api.post("/auth/login", { data: { email, password } });
  expect(response.status(), `login ${email}`).toBe(200);
  return ((await response.json()) as { accessToken: string }).accessToken;
}

const superAdminTokens = new WeakMap<APIRequestContext, string>();

/**
 * Lists a person in the university directory (Super Admin API), as registration now requires.
 * The department is the e2e department and the designation is Professor, both from the seed.
 */
export async function addToDirectory(
  api: APIRequestContext,
  email: string,
  fullName: string,
): Promise<void> {
  let token = superAdminTokens.get(api);
  if (!token) {
    token = await login(api, STAFF.superAdmin, STAFF_PASSWORD);
    superAdminTokens.set(api, token);
  }
  const find = async (path: string, name: string): Promise<number> => {
    const response = await api.get(path, { headers: bearer(token!), params: { q: name } });
    expect(response.status(), path).toBe(200);
    const { data } = (await response.json()) as { data: { id: number; name: string }[] };
    const match = data.find((item) => item.name === name);
    expect(match, `${name} in the seeded directory`).toBeDefined();
    return match!.id;
  };
  const departmentId = await find("/directory/units?kind=Department", DEPARTMENT);
  const designationId = await find("/directory/designations", "Professor");
  const created = await api.post("/directory/people", {
    headers: bearer(token),
    data: { email, fullName, profile: "Teacher", departmentId, designationId },
  });
  expect(created.status(), `add ${email} to the directory`).toBe(201);
}

/** Register, confirm the code read from the mail inbox and return the onboarding token. */
export async function registerAndVerify(api: APIRequestContext, email: string): Promise<string> {
  const registered = await api.post("/auth/register", { data: { email } });
  expect(registered.status()).toBe(202);
  const code = await latestOtpCode(email);
  const verified = await api.post("/auth/otp/verify", { data: { email, code } });
  expect(verified.status()).toBe(200);
  return ((await verified.json()) as { onboardingToken: string }).onboardingToken;
}

/** Signature, mobile and a first password: who the person is comes from the directory. */
export async function finishProfile(api: APIRequestContext, onboardingToken: string) {
  const signature = await api.post("/me/signature", {
    headers: bearer(onboardingToken),
    multipart: { file: { name: "signature.png", mimeType: "image/png", buffer: PNG } },
  });
  expect(signature.status()).toBe(200);
  const profile = await api.put("/me/profile", {
    headers: bearer(onboardingToken),
    data: { mobile: "01711111111", password: USER_PASSWORD },
  });
  expect(profile.status()).toBe(200);
}

export interface Account {
  email: string;
  name: string;
  id: string;
  token: string;
}

/** A verified Teacher with profile, signature and password, logged in. */
export async function createTeacher(api: APIRequestContext, prefix: string): Promise<Account> {
  const email = `${unique(prefix)}@sust.edu`;
  const name = `E2E ${prefix}`;
  await addToDirectory(api, email, name);
  await finishProfile(api, await registerAndVerify(api, email));
  const token = await login(api, email, USER_PASSWORD);
  const me = await api.get("/me", { headers: bearer(token) });
  return { email, name, token, id: ((await me.json()) as { id: string }).id };
}

/**
 * Makes an existing account the head of the department: the Super Admin gives the account's
 * directory person an approval authority on it (the role then follows).
 */
export async function makeDepartmentHead(
  api: APIRequestContext,
  superAdminToken: string,
  account: Pick<Account, "email">,
): Promise<void> {
  const found = await api.get("/directory/people", {
    headers: bearer(superAdminToken),
    params: { q: account.email },
  });
  expect(found.status()).toBe(200);
  const { data } = (await found.json()) as {
    data: { id: string; email: string; department?: { id: number } }[];
  };
  const person = data.find((item) => item.email === account.email);
  expect(person?.department, `${account.email} in the directory`).toBeDefined();
  const response = await api.post("/directory/authorities", {
    headers: bearer(superAdminToken),
    data: { personId: person!.id, unitId: person!.department!.id },
  });
  expect(response.status()).toBe(201);
}

export async function createDriver(
  api: APIRequestContext,
  inChargeToken: string,
  name: string,
): Promise<string> {
  const response = await api.post("/drivers", {
    headers: bearer(inChargeToken),
    data: { name, designation: "Driver" },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

export async function createVehicle(
  api: APIRequestContext,
  inChargeToken: string,
  registrationNumber: string,
  options: { category?: "Car" | "Microbus"; permanentDriverId?: string } = {},
): Promise<string> {
  const response = await api.post("/vehicles", {
    headers: bearer(inChargeToken),
    data: {
      registrationNumber,
      category: options.category ?? "Car",
      ...(options.permanentDriverId ? { permanentDriverId: options.permanentDriverId } : {}),
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

export interface SubmittedRequisition {
  id: string;
  tripId: string;
  status: string;
}

export function requisitionBody(
  kind: "personal" | "official",
  purpose: string,
  date = "2031-03-04",
): Record<string, unknown> {
  const trip =
    kind === "personal"
      ? {
          date,
          startTime: "09:00",
          endTime: "11:00",
          vehicleCategory: "Any",
          destination: "Zindabazar",
        }
      : {
          date,
          startTime: "09:00",
          endTime: "11:00",
          vehicleCategory: "Microbus",
          routeText: "Campus -> Ambarkhana -> Campus",
        };
  return {
    mode: "submit",
    requisitionType: kind === "personal" ? "Personal" : "Departmental/Official",
    purpose,
    declarationConfirmed: true,
    trips: [trip],
  };
}

/** Submits a requisition with one trip. The server decides the status (a Personal one skips the head). */
export async function submitRequisition(
  api: APIRequestContext,
  token: string,
  kind: "personal" | "official",
  purpose: string,
): Promise<SubmittedRequisition> {
  const response = await api.post("/requisitions", {
    headers: bearer(token),
    data: requisitionBody(kind, purpose),
  });
  expect(response.status()).toBe(201);
  const body = (await response.json()) as { id: string; status: string; trips: { id: string }[] };
  return { id: body.id, status: body.status, tripId: body.trips[0]!.id };
}

/** Calls an authenticated endpoint and expects success; for steps a journey does not drive. */
export async function call(
  api: APIRequestContext,
  token: string,
  method: "post" | "put" | "patch",
  path: string,
  data: unknown = {},
): Promise<void> {
  const response = await api[method](path, { headers: bearer(token), data });
  expect(response.status(), `${method.toUpperCase()} ${path}`).toBeLessThan(300);
}
