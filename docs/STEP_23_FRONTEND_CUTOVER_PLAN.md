# Step 23 — Frontend cut-over: sub-plan

Part of `BACKEND_STEP_BY_STEP_PLAN.md` (Part 2). Step 23 is too large for one change, so it is
split into small sub-steps (23.1 … 23.12). Each sub-step is one patch and one commit:
`Step 23.N: <title>`.

**Spec:** Part 1 §17 (frontend integration), §7 (API conventions), §21 item 7 (role journeys).
**API contract:** `backend/docs/openapi.yaml`. Where it is untyped (slips, mileage, student-transport
schedule) the backend source is the reference.

## Rules for every sub-step

1. Replace one module only, in the order below. Delete the localStorage code it replaces in the same patch.
2. Quality gate in `frontend/`: `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass.
3. Until 23.11 the app may be only partly cut over (modules not yet done still use their old hooks).
   It must still compile and the finished modules must work against the real API.
4. The server is the only source of status, role, requester, application number and permissions.
   The client never computes them.
5. Keep hook names and return shapes where it keeps page components unchanged.
6. Do not add features that are not in the plan.

## Facts about the API that shape the work

| Topic                 | What the frontend must do                                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Base URL              | `VITE_API_BASE_URL` = `http://localhost:4000/api/v1` (the current `.env.example` value `/api` is wrong).                        |
| Tokens                | Access token only in memory. Refresh cookie is httpOnly; `/auth/refresh` and `/auth/logout` need header `X-Requested-With: fetch`. |
| Onboarding token      | Returned by `/auth/otp/verify`; accepted only by `/auth/me`, `/me/profile`, `/me/signature`. No refresh for it.                  |
| Errors                | `{ error: { code, message, details, requestId } }`; one automatic refresh + retry on `401 UNAUTHENTICATED`.                      |
| Files                 | `signatureUrl` and `supportingDocumentUrl` are `/api/v1/files/:id` and need the bearer token (fetch as blob, also for jsPDF).     |
| IDs and dates         | IDs are strings; dates `YYYY-MM-DD`, times `HH:mm`, timestamps ISO UTC.                                                          |
| Trips                 | `stoppageSequence` and `passengerGroups` are optional; the allocation (vehicle, driver) is embedded in each trip.                |
| Schedule type         | The API only returns `"Single"`.                                                                                                 |
| Application number    | Preview from `GET /requisitions/next-number`; the number returned by `POST /requisitions` is authoritative.                      |
| Lists                 | Role-scoped endpoints replace filtering one global array: `/requisitions/mine`, `/recommender/*`, `/admin/requisitions?tab=`.    |
| Vehicle eligibility   | `GET /trips/:id/vehicle-options` returns every vehicle with `eligible`, `blockers`, `warnings`; the picker shows all of them.    |
| Allocation guards     | Enforced by the server (409 with a code); the client only displays the message.                                                 |
| Notifications         | Created by the server; the client lists, marks read and polls `/notifications/unread-count`.                                     |

## Sub-steps

### 23.1 — Foundation and Auth

**Build**
- `shared/api/client.ts`: `fetch` wrapper (base URL, bearer from memory, `credentials: "include"`, error parsing into `ApiError`, single-flight refresh and one retry on 401).
- `shared/api/auth.ts`: register, verify OTP, resend, login, refresh, logout, me.
- TanStack Query added; `QueryClientProvider` in `main.tsx`.
- `AuthProvider` + `useAuth` (same return names: `currentUser`, `isAuthenticated`, `isVerified`, `login`, `logout`): token in memory, session restored on load with `/auth/refresh`.
- `LoginPage`, `RegisterPage`, `OtpPage`, `RequireAuth`, `LogoutButton` on the API. OTP code, expiry and attempts come from the server; the pending email is kept in memory, not in storage.
- The OTP "dev preview" banner shows only when the server returns `devCode` and the build is not production.
- Delete: `useOtp.ts`, `utils/passwordUtils.ts`, `STORAGE_KEYS.session/otpChallenges/pendingEmail`, `types/otp.ts` client-side challenge type.
- `.env.example`: `VITE_API_BASE_URL`.

**Tests:** unit tests of the client (error parsing, refresh once then retry, no retry loop, concurrent 401s share one refresh).
**Done when:** register → OTP → login → refresh on reload → logout works in the browser; deactivated and wrong-password messages come from the server.

### 23.2 — Directory and Profile

**Build:** `shared/api/directory.ts`, `shared/api/profile.ts`. `ProfileSetupPage` (profile, password, signature upload), `ProfilePage`, password change, department and office lists from `/directory/*` instead of `sustDirectory.ts`. Password-minimum copy follows the server rule (8 characters).
**Done when:** a new applicant finishes onboarding (profile + signature + password) and the signature shows via an authenticated blob URL.

### 23.3 — Users (Super Admin)

**Build:** `shared/api/users.ts`; `useUsers` becomes a paged query + mutations on `/users`; `UsersPage`, `CreateAccountForm`, `EditAccountForm`, `UsersTable`. Remove the seed-account logic from `useUsers.ts`. Server messages for self-role change and last Super Admin are shown as they are.
**Done when:** create, edit, deactivate and delete work; the guards return the server's error text.

### 23.4 — Fleet

**Build:** `shared/api/{drivers,vehicles,offDays,transportSchedule}.ts`; `useDrivers`, `useVehicles`, `useOffDays`, `useTransportSchedule`, `useVehicleDriverAssignment` on the API (the permanent-driver rules move to the server); pages and forms of drivers, vehicles, off-days, schedule. `/schedule/lookup` feeds the schedule page.
**Done when:** every fleet action works; server conflicts (duplicate registration, vehicle in use, off-day clash) are displayed.

### 23.5 — Requisitions (applicant)

**Build:** `shared/api/requisitions.ts`; `RequisitionForm` becomes a payload builder (§12.7 body, no client status; `requiresRecommendation` only picks the button label). `ApplyRequisitionPage` uses `POST /requisitions` (`mode: draft|submit`), `PUT /requisitions/:id/resubmit`, supporting document upload, `next-number` preview. `MyRequisitionsPage`, `ApplicantRequisitionDetail`, `RequesterSummary` use `supportingDocumentUrl` / `signatureUrl`. Drafts can be continued or deleted.
**Done when:** apply → send-back → edit → resubmit works; the number shown after submit is the server's.

### 23.6 — Recommender

**Build:** `shared/api/recommender.ts`; inbox, history, count, recommend, reject, send back for the Department Head pages and `RecommenderActions`.
**Done when:** a head sees only requisitions in scope and acts on them; the server's role/scope errors are shown.

### 23.7 — Allocation, forward and approvals

**Build:** `shared/api/{adminRequisitions,trips}.ts`; `RequisitionsPage` uses `/admin/requisitions?tab=`; `AllocationPicker` uses vehicle options (blockers and warnings shown); assign, remove, forward, send back, approve, reject, reset, send back to In-Charge; stricter Administrator-queue rule (§11.5). `useAllocations` is removed (allocation is part of each trip).
**Done when:** the In-Charge and Administrator journeys of §21 item 7 work up to approval.

### 23.8 — Slips and mileage

**Build:** `shared/api/{slips,mileage}.ts`; confirmation slip and duty slip PDFs are drawn from the API payload (images fetched with the token); slip history, regenerate and the In-Charge driver-slip download (no record); complete trip, record mileage, `MyMileagePage`. Remove `useDutySlips` and `useMileageEntries`.
**Done when:** slips download, mileage is recorded once per trip, and the requisition reaches Ready for Accounts.

### 23.9 — Allocation guards

**Build:** delete the client-side `allocationGuards.ts` and its use in fleet forms; show the server's `409` text and the clashing allocations.
**Done when:** each guard of §11.9 is shown correctly in the UI.

### 23.10 — Notifications

**Build:** `shared/api/notifications.ts`; `useNotifications` polls `unread-count` and lists/marks read through the API; `NotificationBell`, `NotificationsPage`. Remove every client-side notification builder and `addNotification` call.
**Done when:** no client code creates a notification; the bell count follows the server.

### 23.11 — Dashboards

**Build:** `shared/api/dashboard.ts`; the Transport In-Charge, Administrator and Super Admin dashboards use `/dashboard/operations`; applicant and Department Head use `/dashboard/applicant`. A Department Head is routed to the applicant dashboard (plan §20 note in `PROGRESS.md`).
**Done when:** each dashboard shows the server numbers.

### 23.12 — Clean-up and browser journeys

**Build:** delete `useLocalStorageCollection.ts`, `storageKeys.ts` and any leftover store; add Playwright tests for the five role journeys of §21 item 7, run against a real API and a test database.
**Done when:**
- [ ] `grep -rn "localStorage" frontend/src` shows no data store.
- [ ] The five role journeys pass in the browser.

## Progress

| Sub-step | Title                         | Status      |
| -------- | ----------------------------- | ----------- |
| 23.1     | Foundation and Auth           | done        |
| 23.2     | Directory and Profile         | done        |
| 23.3     | Users                         | done        |
| 23.4     | Fleet                         | done        |
| 23.5     | Requisitions (applicant)      | done        |
| 23.6     | Recommender                   | done        |
| 23.7     | Allocation, forward, approvals | done        |
| 23.8     | Slips and mileage             | done        |
| 23.9     | Allocation guards             | done        |
| 23.10    | Notifications                 | done        |
| 23.11    | Dashboards                    | done        |
| 23.12    | Clean-up and browser journeys | done (journeys written, not yet run) |

When 23.12 is done, a short Step 23 entry (with deviations) is added to `backend/docs/PROGRESS.md`.
