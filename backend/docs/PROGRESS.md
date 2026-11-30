# Progress log

One entry per step: step number, date, what was done, and any deviation from the plan (with the reason).

## Step 0 — Repository, tooling and local environment — 2026-11-25

- Created the `backend/` project: `package.json` (ESM), strict `tsconfig.json` (`NodeNext`, `outDir: dist`) plus `tsconfig.build.json`, ESLint (flat config), Prettier, Vitest.
- Installed all runtime and dev dependencies listed in the plan.
- Added scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `migrate`, `migrate:rollback`, `seed`, `db:reset` (refuses to run when `NODE_ENV=production`), plus `format` / `format:check`.
- Added `docker-compose.yml` (MySQL 8.0 with utf8mb4 / `utf8mb4_0900_ai_ci` / UTC, a second `sust_transit_test` database created by `docker/mysql-init/`, and MailHog).
- Added `.env.example` with every variable from Part 1 §6.
- Created the folder skeleton from Part 1 §5 (placeholder files export nothing yet).
- Added `.github/workflows/server-ci.yml` (Node 22, MySQL 8 service, format check, lint, typecheck, build, test).
- Added a minimal `knexfile.ts` so `npm run migrate` can connect from Step 0; Step 2 replaces it with the full version.

Deviations / notes:

- Added `format:check` (Prettier) to CI, matching the frontend workflow; the plan only lists lint, typecheck and test.
- Added `tsconfig.build.json` so `npm run build` excludes tests and scripts from `dist/`.
- Node 22 LTS is used instead of Node 20: Vitest 5 requires Node >= 22.12 and the repo `.nvmrc` is already 22 (Part 1 §4 allows 22 LTS). `@types/node` is pinned to v22 for the same reason.
- The MySQL init script grants the test database to a user named `sust_transit`; change it if `DB_USER` changes.

## Step 1 — Config, app shell, errors, validation, logging — 2026-11-25

- `src/config/env.ts`: Zod schema for every variable in Part 1 §6. Collects all problems and exits with a readable message. Production additionally requires `OTP_DEV_ECHO=false`, `COOKIE_SECURE=true` and a `JWT_ACCESS_SECRET` of at least 32 characters. `parseEnv()` is pure (used by tests); `env` is parsed once at start-up.
- `src/config/constants.ts`: all enums from §11.1 plus the `ENUM` columns in §10.2, as `as const` arrays with derived types, plus HTTP limits.
- `src/errors/AppError.ts`: `AppError` and factories (`badRequest`, `unauthenticated`, `forbidden`, `notFound`, `conflict`, `invalidState`, `validation`, `rateLimited`).
- Middleware: `requestId`, `validate`, `errorHandler`, `notFound`, `rateLimit` (global limiter plus `createRateLimiter` factory for Step 4).
- `src/app.ts` builds the app without `listen`; `src/server.ts` listens and shuts down gracefully on `SIGTERM`/`SIGINT`.
- `GET /api/v1/health` (503 with `db: "down"` when `SELECT 1` fails or takes more than 2 s) and `GET /api/v1/version`.
- `src/db/config.ts` + `src/db/knex.ts`: single Knex instance (needed by `/health`); `knexfile.ts` now reuses the validated config.
- `src/config/logger.ts`: pino, silent in tests, redacts the `Authorization` header, cookies and `password` fields.
- Tests: 59 (env parsing and production rules, error factories, middleware in isolation, app shell, health with DB up and down).

Deviations / notes:

- **Fix to Step 0:** `tsconfig.build.json` used `rootDir: "."`, which would have produced `dist/src/server.js` instead of the `dist/server.js` that `npm start` runs. It now builds only `src` with `rootDir: "src"`. Migrations and seeds are not compiled into `dist/`; they run through `tsx` (revisit in Step 25, deployment).
- `TRUST_PROXY=true` is applied as `trust proxy = 1` (one hop), not `true`, because `true` trusts a client-controlled `X-Forwarded-For` chain and would let clients dodge rate limits.
- A request body over 100 kb returns **413** with code `BAD_REQUEST`; the plan only lists 400 for body-parser errors.
- Required variables with no default: `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_ACCESS_SECRET`, `CLIENT_ORIGIN`. Everything else falls back to the Part 1 §6 values.
- `/health` returns `status: "ok"` when the database is reachable and `status: "error"` (HTTP 503) otherwise.
- `validate()` reports body problems with plain paths (`trips.0.startTime`) and prefixes params/query problems (`params.id`, `query.page`). A missing body is treated as `{}`.
- Tests force `DB_NAME=sust_transit_test` (`tests/setup.ts`) so they can never touch the development database.

## Step 2 — Database layer and migrations (all tables) — 2026-11-25

- Six migrations create every table from Part 1 §10.2 as raw `CREATE TABLE` statements copied from the spec, each with `ENGINE=InnoDB`, `utf8mb4` and `utf8mb4_0900_ai_ci` stated explicitly: `001_directory_and_files`, `002_users_and_auth`, `003_fleet`, `004_requisitions`, `005_allocations_slips_mileage`, `006_notifications_and_audit`. `files` is created before `users` (signature FK); each `down` drops its tables in reverse dependency order.
- `src/db/transaction.ts`: `withTransaction(fn)` commits on success and rolls back and re-throws on error.
- Test infrastructure: `tests/globalSetup.ts` migrates the test database once per run; `tests/helpers/` has `truncateAll()` (refuses any database except `sust_transit_test`), a migration runner and row factories.
- Tests (130 in total, 71 new): table list and `up -> down -> up`, ENGINE/collation, an enum drift guard comparing every `ENUM` column to `config/constants.ts`, every unique key, every `CHECK`, `ON DELETE` behaviour (CASCADE / SET NULL / RESTRICT), the history table surviving deletions, value round-tripping, and `withTransaction` commit and rollback.
- New script `npm run migrate:rollback:all` (see below).

Deviations / notes:

- **21 tables, not 20.** The plan's checklist says "all 20 tables", but §10.2 defines 21 (`directory_units`, `files`, `users`, `otp_challenges`, `refresh_tokens`, `drivers`, `vehicles`, `vehicle_off_days`, `student_transport_vehicles`, `student_transport_slots`, `requisition_counters`, `requisitions`, `trips`, `allocations`, `allocation_history`, `duty_slips`, `duty_slip_trips`, `confirmation_slips`, `mileage_entries`, `notifications`, `audit_logs`). All 21 are created; Knex adds its own `knex_migrations` and `knex_migrations_lock`.
- **Spec bug fixed in `notifications`:** §10.2 declares `UNIQUE KEY uq_notif_dedupe (dedupe_key)` but never defines the column, which MySQL rejects. Added `dedupe_key VARCHAR(190) NULL` (Step 19's `notifyUsers` takes an optional `dedupeKey`; MySQL allows many NULLs under a unique key).
- **`npm run migrate:rollback --all` does not work as written in the plan:** npm consumes `--all` as its own flag, so the script rolls back only the last batch. Use `npm run migrate:rollback:all` (or `npm run migrate:rollback -- --all`).
- Migrations use literal `ENUM` lists rather than importing `constants.ts`, so an old migration can never change meaning; the drift-guard test fails if the two disagree.
- Tests run migrations through the Knex CLI in a child process (Vitest cannot hand TypeScript migration files to Knex), and test files run one at a time (`fileParallelism: false`) because they share one database.
- `files.owner_user_id` has an index but no foreign key, exactly as in §10.2 (a FK would make `users` and `files` circular).
- `dateStrings: true` means `DATETIME(3)` columns come back as `"2026-11-25 08:00:00.000"` (UTC, not ISO); services must convert when building API responses.

## Step 3 — Domain layer (pure logic ported from the frontend) — 2026-11-26

- `src/domain/` now holds every business rule that needs no database: `permissions`, `recommendation`, `requisitionStatus` (status computation, queues, and the §11.2 transition table as data with `assertTransition`), `validators` (3-hour rule, route parsing, `buildTripFromInput`), `schedule`, `vehicleEligibility`, `allocationGuards`, `mileage`, `applicationNumber` and `slips`.
- `src/types/index.ts` defines the small camelCase shapes (`TripLike`, `AllocationLike`, `VehicleLike`, ...) the domain works on, so it never depends on database rows.
- Tests: 317 domain tests (447 in total), no database. They include every mandatory case from the step plan, plus a purity test that fails if a domain file imports Express, Knex, the DB or the env config, touches `process.env`, or reads the clock.

Deviations / notes:

- **Stricter Administrator queue** (as the plan requires): `Partially Approved` is only in the queue while a trip is still `Pending`. The frontend helper `isInTransportAdministratorQueue` still uses the old rule and should be changed to match (Part 1 §20).
- **`computeApplicationStatus` and Completed trips:** the frontend version ignores the `Completed` trip status. Here a `Completed` trip counts as approved, so deciding a sibling trip after another was completed cannot demote the requisition; if every trip is `Completed` the current status is kept (the completion rules own it).
- **`isSustEmail` hardened:** exactly one `@` and a non-empty local part (the frontend accepted `@sust.edu`).
- **`todayString(now)` takes the clock** and uses `Asia/Dhaka` (Part 1 §20); the guards take `today` as an argument. `getWeekdayFromDate` reads `YYYY-MM-DD` as a plain calendar date (via UTC), so it does not depend on the server's time zone, and it throws on invalid dates such as `2026-02-30`.
- `toMinutes` ignores seconds (trips are entered as `HH:mm`; MySQL returns `HH:mm:00`).
- `buildTripFromInput` throws a 422 `VALIDATION_ERROR` (`trips.N.destination` / `trips.N.routeText`) on unusable input, and takes an optional trip index.
- **Additions beyond the step list:** `resolveSubmissionStatus` (rules 11.3 and 11.4 in one place), `snapshotDepartment`, `computeStatusAfterTripCompletion` (§11.7), `toAllocationConflictDetails` (the `details.allocations` shape of §11.9), `isApplicationNumber`, `assign_vehicle` in the transition table, and `APP_TIME_ZONE` / `MAX_TRIP_HOURS` in `config/constants.ts`.
- **Not decided here:** when a requisition becomes `Ready for Accounts`. §11.2 says "when mileage is recorded for every Completed trip" while table row 13 says "after all trips Completed"; Step 18 (mileage) needs to settle which one applies when some trips are still `Approved`.
- User-facing messages keep the frontend's wording, including the em/en dashes.

## Step 4 — Passwords, OTP, email and tokens (services) — 2026-11-26

- `services/password.ts`: argon2id `hashPassword` / `verifyPassword` (never throws; false for a missing or malformed hash), `assertPasswordPolicy` (min from `PASSWORD_MIN_LENGTH`, default 8; max 128), and `burnPasswordCheck` so Step 5 can make "unknown email" take as long as "wrong password".
- `services/otp.ts` (Part 1 §8.2): `generateCode` (`crypto.randomInt`), `issueOtp` (replaces the single challenge per email, 10 min expiry, 60 s resend cooldown, max 5 sends per hour per email, `429 RATE_LIMITED` with `details.retryAfterSeconds`), `verifyOtp` (four failure reasons, attempt counter, deletes the challenge on success) and `otpFailureToError` (`OTP_NOT_FOUND` / `OTP_EXPIRED` / `OTP_INVALID` 422, `OTP_ATTEMPTS_EXCEEDED` 429). Only `salt:sha256(salt:email:code)` is stored.
- `services/mailer.ts`: Nodemailer transport from env, `sendOtpEmail`; logs the code to the console in `development` only; tests use the JSON transport (no sockets) and can inject a stub with `setMailTransport`.
- `services/tokens.ts` (§8.4): `signAccessToken` / `verifyAccessToken` (HS256 only, claims `sub`, `role`, `scope`, `jti`), refresh tokens (256-bit random, SHA-256 hash stored, `family_id`), `rotateRefreshToken` (reuse of a revoked token revokes the whole family and the revocation is committed before the 401), `revokeAllForUser`, `revokeByToken`, and cookie helpers (`httpOnly`, `secure`/`sameSite` from env, path `${API_BASE_PATH}/auth`).
- `middleware/auth.ts`: `authenticate({ allowOnboarding })` loads the user from the database on every request (so deactivation and role changes apply on the next call) and uses the DB role; `requireRole(...)` and `requireCapability(predicate)`. `req.user` is typed through `src/types/express.d.ts`.
- `middleware/rateLimit.ts`: `loginLimiter` (10 / 15 min per IP + email), `registerLimiter` (10 / hour per IP), `otpLimiter` (20 / 15 min per IP), and `resetRateLimitStores()` for tests.
- Also added: `modules/users/user.repository.ts` (`UserRow` -> `UserRecord`), `db/time.ts` (`fromDbDateTime`, `toIso`), the `DbExecutor` type, and the specific error codes of Part 1 §8 / §12 in `AppError.ts`.
- Tests: 97 new (544 in total) covering every item in the step plan, including "no plaintext OTP or token is ever stored".

Deviations / notes:

- **New migration `007_otp_send_window`.** §8.2 asks for "max 5 sends per hour per email", but §10.2's `otp_challenges` is a single replaced row per email, which loses the history needed to count. Two columns (`send_count`, `send_window_started_at`) keep the count, and the row is updated in place on resend. Rolling back drops them.
- **argon2id instead of bcrypt**, so `BCRYPT_COST` is currently unused. Production uses the OWASP minimum (19 MiB, 2 passes); tests use the cheapest valid parameters.
- **No 30-second user cache in `authenticate`.** The plan calls it acceptable, not required; one primary-key lookup per request is cheap and makes deactivation instant.
- **A wrong code that uses the last attempt already returns `attempts-exceeded`** (not `wrong-code`), so the client learns immediately that it must request a new code.
- `verifyOtp` returns the failure instead of throwing. Throwing inside a transaction would roll back the attempt counter; callers commit first, then call `otpFailureToError`.
- Onboarding tokens live 30 minutes (access tokens 15): they have no refresh cookie behind them and the user needs time to read an email and draw a signature.
- A refresh token that is replayed (even by a second browser tab racing the first) revokes the family. The frontend must serialise `/auth/refresh` calls.
- **Bug found by the tests and fixed:** two parallel first requests for the same email could deadlock on InnoDB's gap lock (`ER_LOCK_DEADLOCK`); `issueOtp` now retries duplicate-key and deadlock errors, after which the loser is correctly told to wait for the cooldown.
- Fixed Step 2's hard-coded "6 migrations" assertion so it counts the files in `migrations/` instead.

## Step 5 — Auth endpoints (register, OTP, login, refresh, logout, me) — 2026-11-26

- `modules/auth/` (routes, controller, service, Zod schemas) mounted at `/api/v1/auth`:
  - `POST /auth/register` — SUST-domain check (`422 EMAIL_DOMAIN_NOT_ALLOWED`), verified duplicate `409 EMAIL_TAKEN`, unverified duplicate reuses the account and sends a new code; creates `users(role='Applicant', is_verified=0)`; responds `202 { email, otpExpiresAt, resendAvailableAt, devCode? }`.
  - `POST /auth/otp/verify` — code check and `is_verified = 1` commit together; returns `{ onboardingToken, user }`; failure codes per Part 1 §8.2.
  - `POST /auth/otp/resend` — respects the 60 s cooldown (`429` with `details.retryAfterSeconds`).
  - `POST /auth/login` — order: unknown email -> lock -> deactivated -> unverified / no password -> password check. 5 consecutive failures lock the account for 15 minutes (`429`), success resets the counter and sets `last_login_at`. Returns `{ accessToken, expiresIn, user }` and sets the refresh cookie.
  - `POST /auth/refresh` — needs the cookie and `X-Requested-With: fetch`; rotates the token (family-revoke on reuse is in Step 4's `rotateRefreshToken`); re-reads the user, so a deactivated, unverified or deleted account is refused and all its tokens revoked.
  - `POST /auth/logout` — needs `X-Requested-With: fetch`; revokes this browser's refresh-token family, clears the cookie, `204`.
  - `GET /auth/me` — accepts onboarding tokens; returns `PublicUser` plus `nextStep` (`"otp"` / `"profile-setup"`) while onboarding is unfinished.
- `loginLimiter`, `registerLimiter` and `otpLimiter` from Step 4 are applied to their routes.
- New pieces: `domain/onboarding.ts` (pure `getNextStep` / `missingProfileFields`, reused later by `PUT /me/profile` and requisition submission), `modules/users/user.mapper.ts` (the single `toPublicUser`, never exposes the hash), `middleware/csrf.ts`, the new `user.repository` functions, and the `invalidCredentials` / `accountDeactivated` / `emailDeliveryFailed` error helpers.
- Tests: 95 new (639 in total): 72 integration tests over the real app and MySQL, and 23 unit tests (onboarding rules, mapper, purity guard for the new domain file). Three deliberate bugs (lockout threshold, a leaked token, a missing CSRF check) were each caught by a test.

Deviations / notes:

- **Security fix: no onboarding token from `/auth/login`.** Part 1 §12.1 and Part 2 Step 5 return an `onboardingToken` (plus `user`) when an _unverified_ or _password-less_ account logs in, on nothing but an email address. Onboarding tokens may complete the profile and set the password, so anyone who knew an applicant's email could set a password on the account and later use it (for example for a verified applicant who closed the tab before choosing one). Instead, both cases now email a fresh code (`resume` purpose for verified accounts) and answer `200 { nextStep: "otp", email, otpExpiresAt, resendAvailableAt, devCode? }` with **no token and no user data**. The token is issued only by `POST /auth/otp/verify`, after the owner proved access to the mailbox. Consequence for the frontend: a `nextStep` of `"otp"` always means "go to the code screen"; `"profile-setup"` is learned from `GET /auth/me` after verification. **Step 6 must additionally reject `PUT /me/profile` and `POST /me/signature` for unverified accounts** (defence in depth).
- **Lockout response:** a locked account gets `429 RATE_LIMITED` with a generic message and `details.retryAfterSeconds` (Part 1 §8.1 leaves `429` vs a dedicated code to the owner). After the lock is set the counter restarts at 0, so a new lock needs five new failures rather than one.
- **`POST /auth/logout` does not require a bearer token.** The table says "any / onboarding", but an expired access token must not stop someone from ending their session. The cookie plus the `X-Requested-With` header is what authorises it; with no valid cookie it is a no-op `204`.
- **`POST /auth/otp/resend` answers `202` for unknown, verified and deactivated addresses without sending anything**, so it cannot be used to list registered emails or to flood the owner of an active account with mail. The 60 s / 5-per-hour limits apply to real unverified accounts.
- **Registering a deactivated, unverified account** returns `403 ACCOUNT_DEACTIVATED` (not covered by the plan).
- **Mail delivery:** with `OTP_DEV_ECHO=false`, an SMTP failure returns `502 EMAIL_DELIVERY_FAILED` and deletes the challenge, so the user is not stuck behind the resend cooldown. With `OTP_DEV_ECHO=true` (development only) the failure is logged and ignored, because the code is in the response anyway.
- **Login while a code is still cooling down** returns the `429` from the OTP service (a user who just registered and clicks "log in" within 60 s is told how long to wait).
- The OTP `code` must be exactly `OTP_LENGTH` digits; anything else is `422 VALIDATION_ERROR` and does not cost an attempt.
- `domain/onboarding.ts` was added to the Step 3 purity test's expected file list.
- Not done here (belongs to later steps): audit rows for login success/failure (Step 7 adds `audit.log`, Step 21 completes the list), and the profile fields themselves (Step 6, so the full register -> verify -> profile -> login test lands there).
- The global limiter allows 300 requests a minute per app instance, so each `describe` in `auth.test.ts` builds its own app.

## Step 6 — Directory, profile, signature, password (the full onboarding journey) — 2026-11-27

- `modules/directory/` (public) at `/api/v1/directory`: `GET /departments` and `GET /offices` return `{ data: string[] }`, active units only, alphabetical. `resolveUnitName(kind, name)` returns the directory's own spelling of a unit (case-insensitive match, canonical result) and is what Step 7's head-scope validation should reuse.
- `modules/users/profile.*` mounted at `/api/v1/me`:
  - `GET /me` — own profile (`PublicUser`, plus `nextStep` while onboarding is unfinished). Full token only.
  - `PUT /me/profile` — onboarding token or full token. `fullName` and `mobile` required; Applicant/DepartmentHead also need an applicant type, the type's fields (Student: department + registration number, Teacher: department + designation, Officer: office + designation), names that exist in the directory, an uploaded signature and, the first time, a password. Every problem is reported at once (`422 VALIDATION_ERROR` with a `details` entry per field). One transaction with the user row locked; nothing is saved on failure.
  - `POST /me/signature` — multipart field `file`, or transitional JSON `{ signatureDataUrl }`. PNG/JPEG only, decided from the magic bytes (PNG must also have an `IHDR` chunk), at most `MAX_SIGNATURE_BYTES` (`413`). Stored under a random `uuid.ext` name in `UPLOAD_DIR` (mode 0600), `files` row inserted, `users.signature_file_id` switched, the old row and file removed (disk delete only after the commit; the new file is removed again if the transaction fails). Returns `{ hasSignature: true, signatureUrl }`.
  - `PUT /me/password` — full token; `{ currentPassword, newPassword }`; `204`.
- `modules/files/`: `GET /files/:id` streams a stored file after an owner check (everything else, including a missing file, is the same `404`). Headers: `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=0, must-revalidate`, `inline` for images and `attachment; filename=…` otherwise. Step 21 widens who may read.
- `services/fileStorage.ts` (type sniffing for PNG/JPEG/PDF, random-name writes, safe deletes, a storage-name pattern that makes path traversal impossible, `decodeImageDataUrl`, `sanitizeOriginalName`), `middleware/upload.ts` (multer + `acceptSignature` dispatcher + error mapping), per-user `uploadLimiter` (30/15 min) and `passwordChangeLimiter` (10/15 min), `UNSUPPORTED_MEDIA_TYPE` error code, multer errors mapped in `errorHandler` (`413 PAYLOAD_TOO_LARGE`, `422` for a wrong field name, `400` for anything malformed).
- Seeds: `seeds/01_directory_units.ts` (27 departments with their school, 15 offices; idempotent upsert that never re-activates a unit someone switched off) and `seeds/02_admin_accounts.ts` (the three privileged accounts from §16.2, verified and active, password `SEED_ADMIN_PASSWORD`; accounts that already exist are left alone). `npm run migrate && npm run seed` was run twice against a fresh MySQL 8.0 database: 42 units, 3 users.
- Refactor: `domain/onboarding.ts` now holds one `AFFILIATION_FIELDS` table (applicant type -> its fields) and `pickAffiliation`; `missingProfileFields` uses it. Behaviour unchanged (all Step 5 tests untouched and green).
- Tests: 197 new (836 in total): 133 integration (directory + seeds 12, profile 56, signature 41, password 11, files 10, the register -> verify -> signature -> profile -> log in journey 3) and 64 unit (file sniffing, data URLs, storage names, affiliation rules, profile schemas, upload error mapping, password policy, and a drift guard that fails if the seed's department/office names differ from the frontend's `sustDirectory.ts`). Three deliberate bugs (type sniffing accepts anything, signature no longer required, any user may download any file) were each caught (18, 4 and 1 failing tests). **Bug found by the tests and fixed:** `data:image/png;base64,` with an empty payload was accepted by `decodeImageDataUrl`.

Deviations / notes:

- **Files are read into memory by multer, not written to disk first** (Part 2 Step 6 says "disk storage"). The bytes are validated and only then written, so unchecked content never touches `UPLOAD_DIR` and a rejected upload leaves nothing to clean up. Memory use is bounded by the 1 MB signature limit (5 MB for Step 11's documents).
- **A password can be set through `PUT /me/profile` only while the account has none.** Once it has one, sending `password` there is `422` pointing to `PUT /me/password`; otherwise a stolen access token could change the password without knowing the old one. The frontend's profile page (which today changes it without the old password) must use `PUT /me/password` with `currentPassword` at Step 23.
- **`PUT /me/password` revokes all of the user's refresh tokens**, including the one in the current browser (the cookie path is `/api/v1/auth`, so `/me/*` cannot tell which one is current). The access token in use keeps working until it expires (at most `JWT_ACCESS_TTL`), then the user must log in again. A wrong current password is `422` on `currentPassword`, not `401`, so the client does not treat it as an expired session. New password equal to the current one is `422`.
- **DepartmentHead is treated like an Applicant here.** Part 1 §12.3 says role-scope fields are not editable, but a Department Head also submits requisitions and Step 3's `needsApplicantProfile` already requires the full profile and signature for that role. So the applicant fields are editable; only `role`, `headOfDepartment` and `headOfOffice` are not (unknown keys are rejected, so they cannot be sent). Transport Office and Super Admin accounts may change only `fullName` and `mobile`; any non-blank applicant field is `422 "This field cannot be changed for your role."`.
- **Fields that do not belong to the applicant type are ignored and stored empty** (Officer: no department or registration number, etc.). The frontend form keeps values typed before the user switched type, and a stale department on an Officer would otherwise win over the office in the `department ?? office` snapshot used for routing. Omitted fields keep their stored value; a blank value for a required field is an error. Names are stored in the directory's spelling.
- **Mobile number format** (not in the plan): 5-30 characters from digits, `+`, `(`, `)`, `-` and space. The frontend only checked "not empty".
- **Completing the profile does not log the user in.** `PUT /me/profile` returns the profile only, as specified, and the 30-minute onboarding token cannot reach anything else. Part 1 §8.3 says the frontend then "sends them to /dashboard", which needs a session. At Step 23 either send the user to the login screen with the email pre-filled (matches the plan's "register -> verify -> profile -> log in"), or decide to issue a session from this endpoint. Not decided here.
- **Transitional JSON signature**: `app.ts` skips the global 100 kb JSON parser for exactly `/me/signature`, and that route parses its own body (limit: signature limit x 4/3 + 1 KB) after authentication, so anonymous callers cannot make the server parse a large body. Drop it when the frontend sends multipart.
- **Seeds**: the department/office data in `seeds/data/directory.ts` was generated from the frontend file, not retyped. The frontend comment says "7 schools" but the file has 6 school headings, so 6 distinct `school` values are stored (the school column is informational). In production `02_admin_accounts` refuses to run while `SEED_ADMIN_PASSWORD` is still the development default; Step 25 documents creating the first Super Admin.
- **Not done here (later steps)**: audit rows for profile changes, signature uploads and password changes (Step 7 adds `audit.log`, Step 21 completes the list); wider access rules for `GET /files/:id` (Step 21); a disk file left behind by a crash between the write and the commit is not found by any cleanup, because the Step 24 cleanup works from database rows. Consider a reconcile pass then. `UPLOAD_DIR` is relative to the working directory, so Step 25 must mount it as a persistent volume.
- Test infrastructure: tests use `UPLOAD_DIR=<tmp>/sust-transit-test-uploads` (emptied by `globalSetup`), never the development `./uploads`.

## Step 7 — Super Admin user management (+ audit and notification helpers) — 2026-11-27

- Shared helpers: `services/audit.ts` (`logAudit(trx, entry)`, `auditContext(req)`; every row carries actor, role, ip and request id and is written in the same transaction as the change), `services/notify.ts` (`notifyUser(trx, …)`, message capped at 1000 characters, optional `dedupeKey` ignored on conflict), `http/pagination.ts` (`{ data, meta: { page, pageSize, total } }`, default 20, max 100, `%`/`_` escaped for LIKE), `domain/accountStatus.ts` (the notification wording), `NOTIFICATION_TYPES` in `config/constants.ts`.
- `modules/users/user.admin.*` mounted at `/api/v1/users`, Super Admin only (database role, full token):
  - `GET /users` — filters `role`, `isActive`, `q` (name, email, mobile), `sort=field:dir` (createdAt, fullName, email, role), `page`, `pageSize`. Never returns hashes or lock counters.
  - `POST /users` — appoints TransportInCharge, TransportAdministrator or SuperAdmin with a password; the account is created verified and active and can log in at once. Policy-checked password, argon2id hash computed before the transaction, `409 EMAIL_TAKEN` (case-insensitive, also under a race). Audit `user.created`.
  - `PATCH /users/:id` — `fullName`, `email`, `mobile` (blank/null clears), `role`, `isActive`, `headOfDepartment`, `headOfOffice`; unknown keys are `422`. Own role/active status cannot be changed (`403`); the last active Super Admin cannot be demoted or deactivated (`409 LAST_SUPER_ADMIN`); a Department Head needs a department or office from the directory (stored in the directory's spelling); leaving that role clears the scope. Deactivation revokes every refresh token, and the very next request with an old access token gets `403 ACCOUNT_DEACTIVATED`. Role/active changes send one `Account Status Changed` notification; audit rows `user.role_changed`, `user.deactivated` / `user.reactivated`, `user.updated` (details) each hold a before/after snapshot. A request that changes nothing writes nothing.
  - `DELETE /users/:id` — Super Admin accounts only, never yourself, `409 USER_HAS_HISTORY` when the account owns requisitions or is referenced elsewhere. Removes refresh tokens, notifications, OTP rows and stored files; disk files are deleted after commit. Audit `user.deleted` keeps the final state.
- Concurrency: an edit locks all active Super Admins (id order) and then the target. InnoDB can still choose a deadlock victim when two admins demote each other at once, so `update` re-runs itself up to three times on `ER_LOCK_DEADLOCK`; the loser then sees the winner's commit and gets `409`. **Found by the tests:** without the retry that race returned `500`.
- Tests: 130 new, 966 in total (101 integration in `users.admin.test.ts`; unit tests for the wording, pagination helpers and audit/notify helpers).

Deviations / notes:

- Audit rows for login, profile, signature and password changes are still not written (Step 21 completes the list).
- `user.reactivated` is an extra audit action (the plan lists only deactivation).
- A stale head scope on a non-head role is ignored and cleared rather than rejected.
- Through HTTP the last-Super-Admin guard is only reachable in a race (the caller is always an active Super Admin and cannot change themselves), so its unit-level tests call the service directly.

## Step 8 — Drivers — 2026-11-27

- `modules/drivers/` (routes, controller, service, repository, schemas, mapper) mounted at `/api/v1/drivers`, behind `authenticate()` and `requireCapability(canManageDrivers)` (Transport In-Charge, Administrator, Super Admin; everyone else `403`, onboarding tokens `403`):
  - `GET /drivers` — `{ data: DriverDto[] }`, unpaginated (Part 1 §7.2 allows it for small reference lists), sorted by name. Filters `status` and `q` (name, designation or phone, case-insensitive, `%` and `_` matched literally). Unknown query keys are `422`.
  - `POST /drivers` — `{ name, designation, phone? }`; the driver is created `Active`. `201` with the DTO.
  - `PATCH /drivers/:id` — `name`, `designation`, `phone` (`null` or `""` removes it). A request that changes nothing writes nothing.
  - `POST /drivers/:id/deactivate` — sets `Inactive` **and** runs `UPDATE vehicles SET permanent_driver_id = NULL WHERE permanent_driver_id = ?` in the same transaction as the status change and its audit row. Already inactive: `200`, nothing written.
  - `POST /drivers/:id/activate` — sets `Active` (the old vehicle link is not restored; assign it again on the vehicle). Already active: `200`, nothing written.
  - `DELETE /drivers/:id` — `204`, or `409 DRIVER_IN_USE` with `details: { vehicles, allocations, dutySlips, allocationHistory }` (counts) while anything still points at the driver.
- DTO: `{ id, name, designation, phone?, status, permanentVehicleId? }`. `permanentVehicleId` is never stored on `drivers`; it is computed by `LEFT JOIN vehicles ON vehicles.permanent_driver_id = drivers.id`, so the vehicle row stays the single source of truth.
- Every write is one transaction that locks the driver row first (`SELECT … FOR UPDATE`) and writes its audit row (`driver.created`, `driver.updated`, `driver.deactivated`, `driver.activated`, `driver.deleted`, each with a before/after snapshot). Lock order for everything that touches both tables is **driver first, vehicle second** (Step 9's assignment code must follow it).
- `src/http/fields.ts`: one `PHONE_PATTERN` and the `phoneNumber` / `clearablePhoneNumber` schema helpers. The two private copies in `profile.schemas.ts` and `user.admin.schemas.ts` now import the pattern (behaviour unchanged).
- Tests: 62 new (1,028 in total): 51 integration (access control by role, create, list filters and search, update, activate/deactivate, delete blockers, audit rows, parallel requests) and 11 unit (schemas, mapper). Three deliberate bugs (deactivate not clearing the link, clearing it outside the transaction, delete ignoring allocations) were caught by 5, 3 and 1 tests.

Deviations / notes:

- **The "deactivation clears the vehicle link" test is a real test now, not `it.todo`.** The plan postponed it to Step 9 because it assumed no way to create a vehicle yet; the `vehicles` table and a test factory exist, so the test inserts the vehicle directly. Step 9 adds the same check through the vehicle API.
- **`DELETE` also looks at `allocation_history`.** The plan lists allocations, duty slips and vehicles. History rows keep a bare `driver_id` (no foreign key, no name snapshot), so deleting the driver would leave rows that point at nobody; this mirrors the rule for vehicles (§10.3). `allocations.driver_id` is `ON DELETE SET NULL` and `duty_slips.driver_id` has no foreign key at all, so the database would silently blank those references; the service refuses before that can happen. A driver who only ever drove can be kept as `Inactive`.
- **Status and the vehicle link are not accepted by `POST` or `PATCH`** (`422 Unrecognized key`). The frontend's form sends them back along with the rest of the driver object; Step 23 must send only `name`, `designation` and `phone`, and use the activate/deactivate endpoints.
- **No `GET /drivers/:id`**: it is not in Part 1 §12.6 and the frontend works from the list.
- Phone numbers use the same pattern as mobile numbers (5-30 characters from digits, `+`, `(`, `)`, `-`, space); the frontend form had no format rule.
- Activate/deactivate are idempotent (`200`, no audit row when nothing changes) rather than `409`, so a double click does no harm.

## Step 9 — Vehicles — 2026-11-27

**Status: verified before Step 10.** It was first written in a sandbox without network. Before starting Step 10 the full gate was run against MySQL 8.0: all 1,061 tests passed; the only findings were one typecheck error in `tests/integration/vehicles.test.ts` (an `unknown`-typed id) and Prettier formatting in three files. Both were fixed in the commit `Step 9 follow-up`, with no behaviour change.

- `modules/vehicles/` (routes, controller, service, repository, schemas, mapper) mounted at `/api/v1/vehicles`, behind `authenticate()` and `requireCapability(canManageVehicles)`:
  - `GET /vehicles` — `{ data }`, unpaginated, sorted by registration; filters `q` (registration or category, `%`/`_` literal), `category`, `status`.
  - `GET /vehicles/:id` — the DTO plus `permanentDriver` summary `{ id, name, designation, phone?, status }`.
  - `POST /vehicles`, `PATCH /vehicles/:id`, `DELETE /vehicles/:id`.
- DTO `{ id, registrationNumber, category, fuelType?, operationalStatus, availableForRequisition, permanentDriverId? }`; no `reservedFor` (`422` if sent).
- Registration is trimmed, inner whitespace collapsed, upper-cased; duplicates (any case) → `409 DUPLICATE_REGISTRATION`, including the unique-key race.
- Driver assignment: driver must exist and be `Active` (`422` on `permanentDriverId` otherwise) and not be another vehicle's driver (`409 DRIVER_ALREADY_ASSIGNED`, new error code). `null` clears it. Locks driver first, vehicle second, as Step 8 requires.
- `DELETE` → `409 VEHICLE_HAS_HISTORY` with `details: { allocations, allocationHistory }` when any such row exists.
- `modules/allocationGuards/allocationGuard.service.ts`: `assertVehicleCanBecomeUnavailable` is a no-op stub (Step 18), called inside the update transaction only when a vehicle moves from available to unavailable (`becomesUnavailable` in `domain/vehicleEligibility.ts`).
- Audit: `vehicle.created`, `vehicle.updated`, `vehicle.deleted` with before/after snapshots.
- Tests added: `tests/integration/vehicles.test.ts`, `tests/unit/vehicleSchemas.test.ts`.

Deviations / notes:

- The optional demo-fleet seed (§16.3) is **not** included: the §16.3 data was not in the supplied plan files and I would have had to invent it.
- `GET /vehicles/:id` returns the driver summary only; off-days arrive in Step 10.
- Inner whitespace in registrations is collapsed (an addition to trim + upper-case).

## Step 10 — Off-days and student-transport schedule — 2026-11-27

- `modules/offDays/` mounted at `/api/v1/off-days`, behind `authenticate()` and `requireCapability(canManageOffDays)` (In-Charge, Administrator, Super Admin; reads too):
  - `GET /off-days` — `{ data }`, oldest first. Filters `vehicleId`, `from`, `to` (inclusive, `from <= to` else `422`). A One-time off-day must fall inside the range; a Recurring one is kept when some date in the range has its weekday (an open-ended range keeps every Recurring one). Logic: `offDayFallsInRange` in `domain/schedule.ts`.
  - `POST /off-days` — `{ vehicleId, type, date?, weekday?, reason? }`, `201`. One-time needs `date` and forbids `weekday`; Recurring the reverse (Zod gives the `422`, the DB `ck_offday_shape` check backs it up). Unknown vehicle → `422` on `vehicleId`.
  - `PATCH /off-days/:id` — `type`, `date`, `weekday`, `reason`. Switching type needs the new type's field in the same request and drops the old one. A request that changes nothing writes nothing. `404` for an unknown id.
  - `DELETE /off-days/:id` — `204`.
- `modules/transportSchedule/` mounted at `/api/v1/transport-schedule` and `/api/v1/schedule`, same roles:
  - `GET /transport-schedule` — `{ data: [{ id, vehicleId, schedule }] }`, ordered by registration number; weekdays always Sun..Sat, `HH:mm`.
  - `PUT /transport-schedule/:vehicleId` — `{ schedule: { Sun?: "HH:mm", … } }`; replaces the whole entry in one transaction (upsert `student_transport_vehicles`, delete + insert slots), keeping the entry id. `201` when created, `200` when replaced. `""` and `null` count as "free all day". Sending the schedule already stored writes nothing. Unknown vehicle → `404`.
  - `DELETE /transport-schedule/:vehicleId` — `204`; `404` if the vehicle or its entry does not exist.
  - `GET /schedule/lookup?date=YYYY-MM-DD` — `{ date, weekday, data: [{ vehicleId, registrationNumber, onOffDay, offDayInfo?, studentTransportFreeAfter?, allocations: [{ tripId, requisitionId, startTime, endTime, purpose }] }] }`. Four queries regardless of fleet size; the off-day and free-after rules use the same domain functions as allocation. Works already against the (still empty) `allocations` table.
- `GET /vehicles/:id` now also returns `offDays` (Part 1 §12.5; promised in Step 9).
- `allocationGuardService` gained `assertOffDayAllowed(vehicleId, offDay, trx)` and `assertScheduleAllowed(vehicleId, schedule, trx)`, both **stubs until Step 18**. They are called inside the transaction, after the vehicle row is locked (`SELECT … FOR UPDATE`) and only when something actually changes. Delete never calls a guard (it only frees the vehicle).
- Shared helpers: `calendarDate()` / `timeOfDay()` in `http/fields.ts` (a real `YYYY-MM-DD` date; 24-hour `HH:mm`), `toHourMinute()` in `db/time.ts`, `addDays()` in `domain/schedule.ts`.
- Audit: `off_day.created|updated|deleted` (entity `off_day`) and `transport_schedule.created|updated|deleted` (entity `transport_schedule`), each with before/after.
- Tests: 115 new (1,176 in total): 45 off-day and 44 schedule/lookup integration tests, 26 unit tests (schemas, mapper, date-range logic). Four deliberate bugs (merge instead of replace, no vehicle lock, lookup ignoring recurring off-days, stale date on type switch) were each caught by 1-4 tests. The concurrency test passed 8 of 8 repeated runs.

Deviations / notes:

- **`purpose` added to each allocation in `/schedule/lookup`.** §12.12 lists `tripId, requisitionId, startTime, endTime`; the frontend's Schedule Lookup page also shows the requisition purpose, and without it Step 23 would need an extra request per allocation. It is additive.
- **Lookup returns `{ date, weekday, data }`** rather than a bare `{ data }`, so the client need not recompute the weekday.
- **`PATCH /off-days/:id` does not accept `vehicleId`** (`422`): an off-day stays with its vehicle; delete and re-create to move it. Part 1 does not say either way.
- **`PUT /transport-schedule` requires at least one weekday with a time** (`422`), matching the frontend form ("Select at least one weekday"). To make a vehicle free all day again, `DELETE` the entry.
- No duplicate check on off-days (two identical rows for one vehicle are allowed): neither Part 1 nor the DB schema forbids it.
- The tests mock the guard stubs to prove they run inside the transaction and that a guard failure rolls back the write and its audit row. Step 18 replaces the stubs and adds the real clash tests.

## Step 11 — Create, draft, submit (applicant side) — 2026-11-28

- `modules/requisitions/` mounted at `/api/v1/requisitions`, behind `authenticate()`:
  - `GET /next-number` — `{ applicationNumber }`, a preview that uses no number (any role).
  - `GET /mine` — `{ data }`, newest first, with trips and `mileageStatus` (Applicant, Department Head).
  - `POST /` — `{ mode: "draft" | "submit", requisitionType, purpose?, declarationConfirmed?, transportUser?, trips }`. `201` with the stored requisition. Supports `Idempotency-Key`; a replay answers with the first response and `Idempotent-Replay: true`.
  - `GET /:id` — owner, in-scope Department Head, or staff. Anybody else (and staff for drafts) gets `404`, never `403`.
  - `PUT /:id` — replaces a draft's fields and trips (`mode` is accepted and ignored; `requisitionType` is required, as in the create body). `POST /:id/submit` — validates the stored draft in full and submits it. `DELETE /:id` — deletes a draft, its trips and its document (`204`).
  - `POST /:id/supporting-document` — multipart field `file`, PDF/PNG/JPEG decided by magic bytes, only in `Draft` or `Information Requested`; replaces the previous file (removed from disk after commit).
- The requester, snapshot (name, profile, department/office, contact), status (`resolveSubmissionStatus`) and application number are decided by the server. Client-supplied `status`, `requesterId`, `id` or any other unknown key → `422`.
- Application numbers `TRS-<year in Asia/Dhaka>-NNN`: counter row created outside the transaction (`INSERT IGNORE`), then `UPDATE +1` and `SELECT … FOR UPDATE` inside it, so numbers are gap-free (a failed submission uses none) and 50 parallel creates give 1..50.
- Validation on submit reports every error at once with paths such as `trips.0.endTime`: purpose, declaration, passenger name/mobile, trip count (Personal exactly 1, others 1–20), required date and times, route (≥2 stops, ≤600 characters), past date, 3-hour hold limit (own message when the end is before the start). Drafts are lenient: incomplete or impossible trips are dropped, but field formats are still checked.
- `409 PROFILE_INCOMPLETE` with `details.missing` when a submission needs profile data that is not there (new error codes `PROFILE_INCOMPLETE`, `IDEMPOTENCY_KEY_REUSED`).
- Notifications and audit rows are written inside the same transaction: on submit, in-scope active Department Heads (needs recommendation), otherwise every active Transport In-Charge; when nobody can recommend, the Super Admins get a `Configuration` notification. Audit: `requisition.created|submitted|deleted|document_uploaded`.
- New migration `008_idempotency_keys` (table `idempotency_keys`, 22 tables in total); `notifyUsers`, `findTransportInCharge`, `findTransportAdministrators`, `findSuperAdmins`, `findDepartmentHeadsForRequisition` added to `services/notify.ts`; `acceptDocument()` added to `middleware/upload.ts`.
- Tests: 128 new (1,304 in total): 63 create/submit, 45 draft/submit/delete/access/idempotency/document integration tests and 20 unit tests. A bug the tests caught: concurrent requests with the same key deadlocked (waiting duplicate inserts each held a shared lock and all tried to upgrade it); `claimIdempotencyKey` now uses `INSERT … ON DUPLICATE KEY UPDATE` as a no-op so waiters queue on the exclusive lock.

Deviations / notes:

- **`idempotency_keys` table is not in Part 1 §10.2** (it lists 21 tables); Part 1 §7.5 requires the key behaviour, so the table was added. Keys expire after 24 hours; an expired key is reused as new.
- **A failed request frees its key**, because the key row commits only together with the requisition.
- **`PUT` ignores `mode`** (Part 1 §12.7); submitting a draft is only via `POST /:id/submit`.
- **A multipart upload with no `file` but another field answers `400`** (the upload limit of 0 fields); one with no body parts at all answers `422`.
- The Super Admin `Configuration` notification when no Department Head is in scope is an addition, so that a requisition cannot wait for a recommender nobody is told about.

## Step 12 — Department Head recommender workflow — 2026-11-28

- `GET /recommender/inbox` (oldest first), `GET /recommender/inbox/count` → `{ count }`, `GET /recommender/history` ("Recommended by me", latest first). Department Head only. Inbox = `Pending Recommendation`, scope match (case-insensitive, trimmed department/office), **never the head's own requisitions**.
- `POST /requisitions/:id/recommend` `{ message? }` → `Recommended`; stamps recommender id/name/message/time; notifies every active Transport In-Charge (`New Requisition`) and the applicant (`Recommendation`).
- `POST /requisitions/:id/reject` `{ reason, remarks? }` → `Rejected`; only the applicant is notified.
- `POST /requisitions/:id/send-back-to-applicant` (Department Head variant) → `Information Requested`; note required (`422` on `remarks`); trips reset to `Pending`; stores `send_back_note`, `sent_back_by` (head's name), `sent_back_at`; only the applicant is notified (`Sent Back to Applicant`). The Transport In-Charge variant is added to the same endpoint in Step 14 (until then a TIC gets `403`).
- Every action locks the row (`FOR UPDATE`), then: draft, other department, the head's own requisition or unknown number → `404`; wrong status → `409 INVALID_STATE`. Change, notifications and audit row (`requisition.recommended|rejected|sent_back`) commit together.
- Code: `modules/requisitions/recommender.service.ts`; routes added to `requisition.routes.ts` (`recommenderRouter` mounted at `/recommender`).
- Tests: 15 in `tests/integration/recommender.test.ts` (scope isolation incl. office scope, own requisition, only-pending inbox, counts, history, role access, recommend → TIC, second call `409`, two-head race, reject, send-back). Kept to the cases that guard behaviour later steps build on.

Fix found along the way (affects Step 11 too): **the pool never set the MySQL session time zone.** `timezone: "Z"` only converts JS dates, so `DEFAULT CURRENT_TIMESTAMP(3)` and `NOW()` used the server's zone while `db/time.ts` reads every DATETIME as UTC. On a server not set to UTC, `created_at`, `recommended_at`, `sent_back_at` would be shifted. `db/config.ts` now runs `SET time_zone = '+00:00'` on every new connection. (It showed up as a failing idempotency-expiry test once the sandbox's MySQL moved to +06.)

Deviations / notes:

- **A head's rejection reason and remarks are stored on the trips** (every trip becomes `Rejected` with them), because `requisitions` has no rejection columns (Part 1 §10.2) and the applicant's screen reads `rejectionReason`/`rejectionRemarks` from the trips.
- **The head's send-back field is `remarks`** (Part 1 §12.8; the step plan calls it "note"). `note` is accepted as an alias, so both names work.
- **Notification wording** for send-back has no separate "reason": `Your requisition was sent back by {head}: {note}`.
- Inbox, count and history are not paginated (a head's queue is small); add paging in Step 24 if needed.

## Step 13 — Transport Office listing, vehicle options and allocation — 2026-11-28

- `GET /admin/requisitions?tab&type&status&from&to&q&page&pageSize` (In-Charge, Administrator, Super Admin): `tab=queue` (default) is the caller's queue — In-Charge: `Recommended` + `Pending on Transport Office`; Administrator: `Pending Administrator` + `Partially Approved` **only while a trip is still `Pending`**; Super Admin: both. `approved` = `Approved`/`Completed`/`Ready for Accounts`; `rejected`; `all` = everything except `Draft`. A Draft is never returned by any tab or filter. Queues sort oldest first, the other tabs newest first. Response `{ data, meta }`; each item has trips, allocations (vehicle + driver) and `mileageStatus`.
- `GET /admin/requisitions/:id` — the requisition plus `mileageEntries` and `slips: { confirmationSlips, dutySlips }` (summary only; Step 16 fills the tables). Draft/unknown → `404`.
- `GET /trips/:tripId/vehicle-options` (In-Charge) → `{ data: [{ vehicle (with permanentDriver), eligible, blockers, warnings }] }`, eligible first then by registration number, computed from fresh data with `getVehicleEligibility`; the trip's own allocation does not block itself.
- `PUT /trips/:tripId/allocation` `{ vehicleId, driverId? }` (In-Charge) → `{ requisition, warnings }`. §11.6 algorithm: lock driver (if sent) → lock vehicle → lock requisition → require In-Charge queue (`409 INVALID_STATE`) and a non-rejected trip → eligibility → `409 VEHICLE_NOT_ELIGIBLE` with `details: { blockers, warnings }` → insert or replace the allocation (date/times copied from the trip; driver defaults to the vehicle's permanent driver) → `allocation_history` `assigned`/`reassigned` + audit. Sending the allocation that already exists changes nothing and writes no history.
- `DELETE /trips/:tripId/allocation` (In-Charge) → `204`, history `removed`; `404` when the trip has no vehicle.
- Unknown vehicle/driver → `422` (paths `vehicleId`/`driverId`); an inactive driver → `422`; drafts and unknown trips → `404`.
- Code: `modules/allocations/*`, `modules/requisitions/adminRequisition.*`.
- **Double-booking safety.** InnoDB's snapshot starts at the first plain read in a transaction. Every read before the vehicle lock is therefore a _locking_ read (driver, vehicle, requisition, trip, allocation), and the trip is pre-read outside the transaction; the eligibility reads come after the lock is granted, so they see what the previous holder committed. Lock order driver → vehicle matches the vehicle API (Step 8).
- Tests (30): `allocation.test.ts` (22) — each blocker, back-to-back, reassign, no-op reassign, warning only, driver/vehicle validation, roles, queue/rejected-trip states, drafts, delete, vehicle options; the concurrency case runs 5 rounds per test and **passed 20 of 20 repeated runs**; with the vehicle lock removed it fails every time. `adminRequisitions.test.ts` (8) — queues per role, no drafts, tabs, filters (incl. `%` in search), paging, content, detail, roles.

Deviations / notes:

- **Response of `PUT /allocation` is `{ requisition, warnings }`** (Part 1 does not give a shape): the screen refreshes from the requisition, and the category-mismatch warning has to travel somewhere.
- **`from`/`to` filter on the requisition's `start_date`** (the first trip's date); Part 1 only names the parameters.
- **`q` searches** application number, requester name, purpose and department (case-insensitive, `%`/`_` literal).
- **The default driver must be Active too** (`422 driverId` otherwise), not only an explicitly sent one.
- **Item 6 of the step (`assertScheduleAllowed` before saving a schedule entry) was already done in Step 10**; the guard is still a stub until Step 18.
- The eligibility check reads allocations on the trip's own date only (an overlap needs the same date), so past-dated trips are also checked against that date's allocations.

## Step 14 — Forward, send-back (In-Charge), resubmit — 2026-11-28

- `POST /requisitions/:id/forward` (Transport In-Charge) — from `Recommended` / `Pending on Transport Office`; every non-rejected trip needs an allocation, otherwise `409 INVALID_STATE` with `details.tripsMissingVehicle` (trip ids). Status → `Pending Administrator`, `transport_office_remarks` cleared, every active Transport Administrator notified (`Forwarded to Administrator`).
- `POST /requisitions/:id/send-back-to-applicant` now accepts the Transport In-Charge as well; **the role in the token picks the rules**. In-Charge variant: note **optional** (blank → stored as `NULL`, still `200`), only from `Recommended` / `Pending on Transport Office`, releases **all allocations** (`allocation_history` `released_on_send_back`), trips → `Pending`, `sent_back_by = "Transport In-Charge"`, applicant notified with the with-note / without-note wording of §12.8.
- `PUT /requisitions/:id/resubmit` (owner, status `Information Requested`) — same payload and validation as a submission. Routing per §11.4: a requisition with a `recommender_id` goes to `Pending on Transport Office`, otherwise §11.3. Keeps the number and `created_at`; trips replaced (ids reused where the client sends them); sets `resubmitted_at`; clears `send_back_note`, `sent_back_by`, `sent_back_at`, `transport_office_remarks`. Notifies the in-scope heads (or all active Transport In-Charge; Super Admins get `Configuration` when no head exists) with type `Resubmission`.
- Code: `modules/requisitions/inCharge.service.ts` (forward, In-Charge send-back); `resubmit` in `requisition.service.ts`; `notifyRequisitionResubmitted` in `requisition.notifications.ts`; `updateAndStampResubmitted` in the repository.
- Tests (`tests/integration/inCharge.test.ts`, 8): forward blocked/allowed + notifications + remarks cleared + state/role/draft checks; send-back without a note (allocations released, history, wording), blank note, with a note (owner sees it), wrong status / draft / role; resubmit routing (a) recommended → Transport Office, (b) head-sent-back → Pending Recommendation + head notified; resubmit validation / owner-only / status checks.

Deviations / notes:

- **Forward, send-back and resubmit notifications have no dedupe key**, because the same requisition can be forwarded, sent back and resubmitted several times; a key would silence the later ones.
- **The In-Charge send-back leaves `transport_office_remarks` alone** (Part 1 does not say to clear it there); it is cleared on forward and on resubmit.
- The note field is `note` for the In-Charge and `remarks` for the head (§12.8); either name is accepted from either role.
- **Not run in the build sandbox:** it had no MySQL and no package access, so lint/typecheck/tests for this step were written but not executed there. Run `npm run lint && npm run typecheck && npm test` after applying.

## Step 15 — Administrator decisions — 2026-11-28

- `POST /trips/:tripId/approve` — status must be `Pending Administrator` / `Partially Approved` and the trip `Pending`. **Re-runs the §11.6 eligibility check** on the trip's allocation (own allocation excluded); blockers → `409 VEHICLE_NOT_ELIGIBLE` with `details.blockers`; a trip with no allocation → `409 INVALID_STATE`. Trip → `Approved`, requisition status recomputed (`computeApplicationStatus`), applicant notified (`Trip Approved`).
- `POST /trips/:tripId/reject` `{ reason, remarks? }` — trip must be `Pending`; trip → `Rejected` with reason/remarks; **its allocation is deleted** (history `released_on_reject`); status recomputed; applicant notified (`Trip Rejected`: `One of your trips was rejected — {reason}: {remarks}.`).
- `POST /trips/:tripId/reset-decision` — trip `Approved`/`Rejected` → `Pending`, rejection fields cleared, **allocation kept**, status recomputed, no notification.
- `POST /requisitions/:id/send-back-to-in-charge` `{ remarks }` (required, `422` on `remarks`) — from the Administrator's queue (`Pending Administrator`, or `Partially Approved` while a trip is still `Pending`); status → `Pending on Transport Office`, `transport_office_remarks` stored (visible to staff), all trips → `Pending` with rejection fields cleared, **all allocations deleted** (`released_on_send_back`), every active Transport In-Charge notified.
- Only the Transport Administrator may call these (`403` for In-Charge, Super Admin, applicants). Every action locks the requisition (then the trip), and the change, notifications and audit row (`trip.approved|rejected|decision_reset`, `requisition.sent_back_to_in_charge`) commit together.
- Code: `modules/requisitions/administrator.{service,controller,routes}.ts` (trip routes mounted at `/trips` beside the In-Charge's); `findVehicle` added to the allocation repository; `loadContext`/`toVehicleLike`/`tripLike` exported from `allocation.service.ts`.
- Tests (`tests/integration/administrator.test.ts`, 7): approve all → `Approved` + notifications + audit; roles / queue state / unknown trip; approve blocked when the vehicle became unavailable; reject (validation, allocation released, history, wording) and the mixed result leaving the Administrator queue; reject-all → `Rejected`; reset keeps the allocation; send-back (remarks required, allocations released, trips reset, In-Charge notified, forward again notifies again, wrong state/role).

Deviations / notes:

- **Reset is allowed only in `Pending Administrator` / `Partially Approved`** (the §11.2 table), not from `Approved` or `Rejected`. Otherwise a head-rejected requisition (all trips `Rejected`) could be revived by an Administrator.
- **Reset does not require a Pending trip** (a finished mixed `Partially Approved` requisition may still be reset, which puts it back in the queue); approve/reject do, which is what puts them in the queue per §11.5.
- **Send-back is refused (`409`) when a trip is already `Completed`**, so a completed trip's allocation (needed for mileage) is never released. Part 1 does not cover this case.
- **A trip reset to `Pending` after a rejection has no allocation**, so approving it answers `409` ("send the requisition back to the In-Charge"); the Administrator cannot allocate.
- No dedupe keys on these notifications (a requisition can be decided, reset and sent back repeatedly).
- Not run in the build sandbox (no MySQL, no package access); run `npm run lint && npm run typecheck && npm test` after applying.

## Step 16 — Slips (confirmation and driver/duty slips) — 2026-11-28

- `GET /requisitions/:id/confirmation-slip` (owner Applicant/Department Head, or Transport Administrator) — builds the JSON of Part 1 §15 from **current** data (`applicationNo`, `requisition`, `requester`, `trips` with vehicle/driver only for `Approved`/`Completed` trips, rejection reasons, `signatureUrl`) and stores a `confirmation_slips` snapshot on **every** call. `409` until `canGenerateSlips` (a draft is `409` for its owner), `404` for anyone else's requisition, `403` for In-Charge / Super Admin.
- `GET /requisitions/:id/duty-slips` (In-Charge, Administrator, Super Admin) — per driver: `eligibleTrips` (`Approved` trips with that driver, sorted by date/time) and the slip history, newest first; older slips `superseded` (+ `supersededById`), the current one `stale` when a trip it lists now has another vehicle or none (`isDutySlipStale`).
- `POST /requisitions/:id/duty-slips` `{ driverId }` (**Administrator only**) → `201` with the slip data. Snapshots driver name/designation and, per trip, vehicle registration/category, date, times and route into `duty_slips` / `duty_slip_trips`; sets `superseded_by_id` on the driver's previous active slip. Locks the requisition, so two concurrent generations cannot both stay active. `409` before approval, `404` when the driver has no approved trip.
- `GET /requisitions/:id/duty-slips/:driverId/data` (**In-Charge and Administrator**) — the data to draw the PDF from the **current** allocation. **Creates no row and supersedes nothing.** `409` before approval, `404` for a driver without approved trips, `403` for applicants, Department Heads and Super Admin.
- Duty-slip payload: `{ slipId (null for a download), applicationNo, status, generatedAt, purpose, driver {id,name,designation,phone}, trips [{ tripId, date, startTime, endTime, route, reportingLocation, reportingTime, vehicle }] }`. `reportingLocation` is the first stop of the route (`Campus` for Personal).
- Code: `modules/slips/slip.{service,controller,routes,schemas}.ts`, mounted inside the requisitions router. Test helper `tests/helpers/workflow.ts` (forwarded / approved requisition) is shared with the Step 15 test.
- Tests (`tests/integration/slips.test.ts`, 7): In-Charge download 409 → 200 with **zero** new `duty_slips` rows and 404/403 cases; generate + regenerate supersede + history order; snapshot survives a vehicle edit, `stale` after the vehicle changes; generate role/state/driver checks; confirmation slip 409 / 404 / owner + Administrator + a recorded row per download / 403.

Deviations / notes:

- **The driver's phone is not snapshotted** (the table has no column for it); it is read live. Name, designation and all trip/vehicle fields are snapshots.
- **A download reads current data even when a slip exists**, because its whole point is "no record, no change"; the stored (possibly older) slips are in the list endpoint.
- **`reportingLocation`** is derived from the stored route (first `→` stop), since no separate column holds it.
- `GET /duty-slips` is allowed for a requisition in any non-draft status (it is simply empty before approval).
- Not run in the build sandbox (no MySQL, no package access); run `npm run lint && npm run typecheck && npm test` after applying.

## Step 17 — Trip completion and mileage — 2026-11-28

- `POST /trips/:tripId/complete` (In-Charge, Administrator) — requisition must be `Approved` / `Partially Approved` / `Completed`, the trip `Approved` → `Completed`. The requisition becomes `Completed` once no trip is left `Approved` or `Pending` (`computeStatusAfterTripCompletion`; never back from `Ready for Accounts`). Independent of mileage. Audit `trip.completed`.
- `POST /trips/:tripId/mileage` `{ distanceKm }` (In-Charge, Administrator) → `201` with the requisition. Requirements: mileage-eligible requisition (Personal + Teacher/Officer, else `409 INVALID_STATE`), trip `Completed` with an allocation, no entry yet (`409 MILEAGE_ALREADY_RECORDED`), `distanceKm` a number ≥ 0.01 and ≤ 999999.99, rounded to 2 decimals (`422` otherwise). When every `Completed` trip has an entry the requisition becomes `Ready for Accounts`. The applicant gets a `Mileage Recorded` notification. Audit `mileage.recorded`.
- `GET /mileage/awaiting` (In-Charge, Administrator): eligible + `Completed` + allocated trips without an entry, oldest first, paged (`{ data, meta }`). `GET /mileage` (In-Charge, Administrator, Super Admin): entries newest first, paged, with `recordedByName`. `GET /mileage/mine` (Applicant, Department Head): own mileage-eligible, non-draft requisitions with `mileageStatus` (`not-ready | awaiting | recorded(distanceKm)`) and their entries.
- `mileageStatus` on the requisition DTO already existed from Step 11 (it uses `getMileageColumnStatus`); nothing to add there.
- Code: `modules/requisitions/completion.service.ts`; `modules/mileage/mileage.{service,controller,routes,schemas}.ts`; new error code `MILEAGE_ALREADY_RECORDED`.
- Tests (`tests/integration/mileage.test.ts`, 8): complete (open sibling keeps it `Approved`, last one makes it `Completed`, a rejected sibling does not block, state/role/unknown checks); record (rounding, `Ready for Accounts`, notification, audit, duplicate `409`); validation and "not completed" guard; students / non-personal / wrong roles; awaiting → recorded across the three list endpoints with per-role visibility.

Fix found along the way: **`administratorTripsRouter` (Step 15) applied its Administrator-only check to the whole router**, so any later router mounted at `/trips` (such as completion, which the In-Charge may call) would have been answered with `403` first. The check is now per route; Step 15's behaviour is unchanged.

Deviations / notes:

- **`Ready for Accounts` follows Part 1 §11.8 literally** (all `Completed` trips have an entry). That cannot strand an unfinished trip, because a mileage-eligible requisition is Personal and a Personal requisition has exactly one trip.
- A successful mileage entry answers **`201`** (a record is created) and returns the updated requisition.
- Not run in the build sandbox (no MySQL, no package access); run `npm run lint && npm run typecheck && npm test` after applying.

## Step 18 — Allocation guards — 2026-11-28

- `allocationGuardService` (`modules/allocationGuards/allocationGuard.service.ts`) is real now; the three stubs from Steps 9, 10 and 13 are gone. The call sites were already in place, inside each transaction after the vehicle row is locked `FOR UPDATE`; assigning a vehicle (Step 13) locks the same row, so a guard and a concurrent assignment cannot both pass.
  - `assertVehicleCanBecomeUnavailable` → `409 VEHICLE_HAS_UPCOMING_ALLOCATIONS` (vehicle set to `Under Maintenance` / `Out-of-Service` / not available for requisition).
  - `assertOffDayAllowed` → `409 OFFDAY_CLASHES_WITH_ALLOCATIONS` (a one-time date, or a recurring weekday, that holds an upcoming allocation; on create and on update).
  - `assertScheduleAllowed` → `409 SCHEDULE_CLASHES_WITH_ALLOCATIONS` (an upcoming allocation starts before the new "free after" time on a scheduled weekday).
  - Every `409` carries `details.allocations: [{ allocationId, requisitionId, tripId, date, startTime, endTime }]` and a message listing the clashing slots. The decision logic is the pure functions of `domain/allocationGuards.ts` (Step 3); the service only loads the vehicle's allocations.
- "Upcoming" = `alloc_date >= today` in `Asia/Dhaka`. Past allocations never block.
- The assignment rules (status/availability, off-day, double-booking, student transport → `409 VEHICLE_NOT_ELIGIBLE`) were already enforced and tested in Step 13; nothing to change.
- Tests (`tests/integration/allocationGuards.test.ts`, 8): vehicle unavailable (three ways, `details.allocations` content, vehicle unchanged, other edits still fine); off-day (one-time, recurring, create and update, other date/weekday allowed); schedule (clash, free at exactly the start time, other weekday); no allocations / past allocation / completed trip never block; one concurrency test (assign vs. out-of-service: exactly one `200` and one `409`, never both). The earlier spy tests in the vehicle, off-day and schedule suites still hold.
- Message wording is not specified in Part 1; the codes and `details` are.

Deviations / notes:

- **An allocation whose trip is already `Completed` does not count as upcoming**, even when dated today or later (it is history; a vehicle should not be stuck because of a trip that has been driven). Part 1 only says "upcoming allocation".
- The guards do not lock the vehicle themselves; they rely on the caller's `FOR UPDATE` as the stub's contract already stated.
- Not run in the build sandbox (no MySQL, no package access); run `npm run lint && npm run typecheck && npm test` after applying, and run the concurrency test several times (`npx vitest run tests/integration/allocationGuards.test.ts` in a loop).

## Fix — get the quality gate green — 2026-11-29

- `recordMileage` checked the requisition status (`assertTransition("record_mileage", …)`) **before** looking for an existing entry. Once the first entry made the requisition `Ready for Accounts`, a repeat on the same trip got a generic `409 INVALID_STATE` instead of the specified `409 MILEAGE_ALREADY_RECORDED` (Part 2, Step 17). The duplicate check now runs first (still inside the transaction, after the requisition is locked).
- Found by running the whole suite against a real MySQL 8: `tests/integration/mileage.test.ts` › "records a Completed personal trip…" was the only failing test of 1386.
- Also removed an unused import (`createOnboardedUser`) from `tests/integration/administrator.test.ts` that made `npm run lint` fail.

## Deployment readiness — FileStore, mail driver and TLS config — 2026-11-29

Changes for the free-tier deployment (Vercel + Render + TiDB Cloud + Brevo). **No API shape changes**; existing behaviour is the default (`DB_SSL=false`, `MAIL_DRIVER=smtp`, `STORAGE_DRIVER=disk`).

| Step  | Change                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `env.ts`: `DB_SSL`, `MAIL_DRIVER` (`smtp` \| `brevo`), `BREVO_API_KEY` (required when `brevo`), `STORAGE_DRIVER` (`disk` \| `db`). `.env.example` and README updated.                                                                                                                                                                                                                                                        |
| 2     | `db/config.ts`: `ssl` from `DB_SSL` (TLS 1.2+, certificate verified), TCP keep-alive, and a pool connection lifetime of 5 minutes (+ 30 s jitter) through Knex's `maxConnectionLifetimeMillis`.                                                                                                                                                                                                                              |
| 4     | `services/mailer.ts`: `MAIL_DRIVER` switch. `brevo` posts to `https://api.brevo.com/v3/smtp/email` (10 s timeout, key only in the `api-key` header, never in errors). `MAIL_FROM` (`Name <addr>` or a bare address) is split into Brevo's `sender`.                                                                                                                                                                          |
| 6, 11 | `services/fileStore.ts`: `FileStore` with a `disk` and a `db` driver. Signature and supporting-document uploads, draft deletion and account deletion go through it. New migration `009_file_blobs.ts` (`file_blobs(file_id PK, content LONGBLOB)`, FK to `files` with `ON DELETE CASCADE`, so no orphan blob can exist). `GET /files/:id` reads through the store, so Step 21's authorisation changes apply to both drivers. |

How the database driver stays transactional: `stage()` runs before the transaction (disk writes the file; db only computes name and hash), `persist()` runs inside it right after the `files` row is inserted (db stores the bytes, so they commit or roll back with the row), `discard()` runs after a rollback or after the commit of a replaced/deleted file (disk deletes the file; db does nothing because the cascade already removed the bytes).

Tests: `tests/unit/deploymentEnv.test.ts` (new env values, pool lifetime, TLS options), `tests/unit/mailer.test.ts` (sender parsing; Brevo request, failure and no key leak), `tests/integration/fileStore.test.ts` (db driver end to end: nothing on disk, same download headers, survives a wiped upload directory, replace/delete leave no blob, access rules unchanged, disk driver unchanged), `tests/integration/migrations.test.ts` (now 23 tables).

Deviations / notes:

- **Not verified against TiDB.** The build sandbox cannot reach TiDB Cloud. Before deploying, run `npm run migrate` against a free TiDB Cloud Starter instance with `DB_HOST`, `DB_PORT=4000`, `DB_SSL=true` and check `utf8mb4_0900_ai_ci`, `CHECK`, the foreign keys (including `file_blobs`) and `FOR UPDATE`. If TiDB refuses the collation, replace `utf8mb4_0900_ai_ci` with `utf8mb4_general_ci` in every migration (and in `tests/integration/migrations.test.ts`).
- The CI workflow keeps its name `server-ci.yml` (renaming it to `backend-ci.yml` was optional).
- A file's bytes are read fully into memory for the db driver. Uploads are capped at 5 MB (`MAX_DOCUMENT_BYTES`), so this is fine; TiDB's default single-row limit is larger than that.
- Step 21 (`purgeOrphanFiles`) only has disk files to purge; the db driver cannot orphan bytes. Step 24's backup script must dump `file_blobs` (it does, as it is an ordinary table) and only tar `uploads/` when `STORAGE_DRIVER=disk`.

## Step 19 — Notifications API — 2026-11-29

- New module `modules/notifications/` (schemas, service, controller, routes), mounted at `/notifications` in `routes.ts`. Every route needs a full-scope login (`authenticate()`); a person only ever sees and changes their own rows.
  - `GET /notifications`: own, newest first (`created_at`, then `id`), paged (`page`, `pageSize` ≤ 100), `unreadOnly=true|false`. DTO `{ id, type, message, timestamp, linkType, linkId, recipientUserId, isRead }`, `timestamp` = `created_at` as ISO-8601 UTC.
  - `GET /notifications/unread-count` → `{ count, recommendationsCount }`. `recommendationsCount` = unread `New Requisition` / `Resubmission` for a Department Head; always `0` for every other role.
  - `POST /notifications/:id/read` → the updated DTO; someone else's or an unknown id → `404`, a malformed id → `422`. Marking an already-read row keeps its first `read_at`.
  - `POST /notifications/read-all` → `204`; only the caller's unread rows change.
- `services/notify.ts` was already final (`notifyUser`, `notifyUsers` with per-recipient dedupe keys, recipient finders, all taking the caller's transaction). **Call-site audit against §13:** every producer (submit, resubmit, recommend, reject, send-back by head / In-Charge, forward, approve, reject trip, send-back to In-Charge, account status change, no-head configuration, mileage) already writes inside the transaction of its event with the specified recipients, type, link and wording; reset-decision writes nothing, as specified. No call-site needed changing.
- Tests: `tests/integration/notifications.test.ts` (8: own-only listing and shape, paging, unread filter, query validation, auth and onboarding-token rejection, counts incl. the head-only `recommendationsCount`, mark one read, 404/422, read-all) and `tests/integration/notificationCatalogue.test.ts` (18, table-style: one test per §13 row, comparing the complete set of rows an event writes — recipients, type, message, link — so a missing or extra row fails; inactive and out-of-scope accounts get nothing; also reset-decision = nothing and a failed event writes nothing).

Deviations / notes:

- Part 2 says "all 15 rows of §13", but the §13 table has 14 rows. The catalogue test covers all 14 and splits the rows with two variants (resubmit to heads vs. to the In-Charge, send-back with vs. without a note), plus the "reset decision notifies nobody" rule.
- `recommendationsCount` is returned as `0` for non-heads rather than omitted (§12.15 marks it optional), so the client can read it unconditionally.

## Step 20 — Dashboards — 2026-11-29

- New module `modules/dashboard/` (service, controller, routes), mounted at `/dashboard` in `routes.ts`. Every number is an aggregate query (`COUNT … GROUP BY`, or one `COUNT(*)`); the only row lists are today's allocations (one calendar day) and the five newest requisitions. "Today" is `todayString(new Date())`, i.e. the `Asia/Dhaka` date.
  - `GET /dashboard/operations` (Transport In-Charge, Transport Administrator, Super Admin; anyone else `403`) → `{ totalVehicles, activeVehicles, underMaintenance, activeDrivers, todaysAllocations, pendingRequisitions, unreadNotifications, accounts? }`.
    - `todaysAllocations`: today's allocations ordered by start time, each with its vehicle (`vehicleRegistrationNumber`, `vehicleCategory`), driver (`driverId`/`driverName`, omitted when none), `date`, `startTime`/`endTime` (`HH:mm`), and the requisition context (`requisitionId`, `tripId`, `requesterName`, `purpose`, `requestedVehicleCategory`).
    - `pendingRequisitions` is the size of the caller's own queue, reusing the `/admin/requisitions` queue rule (`roleQueue`, now exported): In-Charge = `Recommended` + `Pending on Transport Office`; Administrator = `Pending Administrator` + `Partially Approved` while a trip still waits; Super Admin = both. Drafts are never counted.
    - `unreadNotifications` is the caller's own unread count (same query as `/notifications/unread-count`).
  - `GET /dashboard/applicant` (Applicant, Department Head; anyone else `403`) → `{ total, byStatus, tripCounts, pendingMileage, recent }`, always about the caller's **own** requisitions (`requester_id = me`), so a Department Head never sees their department's requisitions here.
    - `byStatus` has one key for every application status (zero-filled); `total` is their sum (drafts included, as on the current page). `tripCounts` has the four trip statuses, zero-filled.
    - `pendingMileage` = Completed trips that have an allocation and no mileage entry, on the caller's mileage-eligible requisitions (Personal, Teacher/Officer). It counts trips, matching `/mileage/awaiting`.
    - `recent` = the five newest requisitions as `RequisitionDto`, identical to the first five of `GET /requisitions/mine`.
- Small reuse changes: `roleQueue` (adminRequisition.service) and `ELIGIBLE_PROFILES` (mileage.service) are exported; `listRequisitionRowsByRequester` takes an optional `limit` so "recent" does not load every requisition of the user.
- Tests: `tests/integration/dashboard.test.ts` (11): role matrix for both endpoints, 401/403 for no token / onboarding token, fleet and driver counts, today's allocations across the UTC/Dhaka date boundary (20:30 UTC is already the next day in Dhaka) with driver and no-driver rows, queue counts per role (incl. a `Partially Approved` with nothing left to decide), own-only unread count, `accounts` for Super Admin only, applicant status/trip counts and the five newest, mileage-pending rules, Department Head sees only own requisitions.

Deviations / notes:

- §12.16 lists no fields for Super Admin, but the frontend's Super Admin dashboard shows Transport Office account counts (total, per role, deactivated). To keep "matches what the frontend shows today", `/dashboard/operations` adds `accounts: { total, byRole, deactivated }` for a Super Admin only (omitted for the other two roles).
- The frontend today counts **both** queues as "Pending Requisitions" for the In-Charge and the Administrator. §12.16 says "in role queue", so the API counts only the caller's own queue. The numbers differ from today's pages whenever the other queue is non-empty; Step 23 should use the API value.
- Applicant `tripCounts` follows the current page: it counts the trips of drafts too (a draft's trips are `Pending`) and also reports `Completed`, which the current page does not show.
- The frontend currently renders the Transport In-Charge dashboard for a Department Head; the plan routes Department Heads to the applicant dashboard (`/dashboard/applicant`). Step 23 must change that route.
- `todaysAllocations` is not capped (the current page shows the first five but counts all). One day's allocations are naturally small (at most vehicles × trips that day); the client can slice.

## Step 21 — Files authorisation and audit-log API — 2026-11-30

- **`GET /files/:id` authorisation** (`modules/files/file.service.ts`). The owner always reads their own file. A Transport Office role (In-Charge, Administrator, Super Admin) reads every signature and the supporting document of every submitted requisition. A Department Head reads a signature only when its owner has a submitted requisition in the head's scope, and a supporting document only when the requisition it is attached to is submitted and in scope (`departmentScopeMatches`, §11.11). Anything else is the same `404` as a missing file. Headers unchanged (`nosniff`, `Cache-Control: private, max-age=0, must-revalidate`).
- **Drafts stay private.** A draft's supporting document is closed to everyone but its owner, and a draft alone never lets a head read the owner's signature (Appendix C rule 2).
- **`purgeOrphanFiles({ now?, minAgeHours? })`** (`modules/files/orphanFiles.ts`, for the Step 24 job). Deletes `files` rows older than 24 h that no `users.signature_file_id` / `requisitions.supporting_document_file_id` points at (each delete repeats the test, so a file attached meanwhile is kept), then the bytes: `file_blobs` goes by `ON DELETE CASCADE`, a disk file is unlinked after its row is gone whichever driver is configured. A second pass removes server-named files in `UPLOAD_DIR` with no row at all and an old mtime; other files are never touched. Returns `{ deletedRows, deletedStrayFiles }`.
- **`GET /audit-logs`** (new `modules/audit/`, mounted in `routes.ts`): Super Admin only, no write routes. Filters `entityType`, `entityId`, `actorId`, `from`, `to` (+ `action`), paged (`page`, `pageSize`), newest first. `from`/`to` accept `YYYY-MM-DD` (a whole Asia/Dhaka day, UTC+6) or an ISO instant with an offset. DTO `{ id (string), actorUserId, actorRole, action, entityType, entityId, before, after, ip, requestId, createdAt }`.
- **Audit events added** (they were the only §19.2 gaps): `auth.login_succeeded`, `auth.login_failed` (reason `unknown_email` / `wrong_password` (+ `lockedOut`) / `account_locked` / `account_deactivated`; entity id is the user id, or `unknown`), `auth.logout`, `user.password_changed`, `user.password_set` (first password during onboarding). No row ever holds a password, hash or token. All other §19.2 events already had `audit.log` calls; `auditEvents.test.ts` proves it.
- Tests: `filesAccess.test.ts` (15: full matrix owner / other applicant / in-scope head / out-of-scope head / In-Charge / Administrator / Super Admin for both purposes, drafts, office heads, unscoped head), `orphanFiles.test.ts` (8), `auditLogs.test.ts` (10: access, read-only, shape, paging, filters, Dhaka day boundaries, 422s), `auditEvents.test.ts` (10: auth events, password events, one journey per event class of §19.2).

Deviations / notes:

- Super Admin may read every signature and submitted-requisition document ("Transport Office roles" in §12.17 is read as the three admin roles, matching `isAdminRole`).
- Failed-login rows are written outside any transaction (there is none), and a failed audit insert makes the login return 500 rather than skip the record.
- Added an `action` filter to `GET /audit-logs`; not in the plan, harmless.

## Step 22 — OpenAPI document and contract tests — 2026-11-30

- **`docs/openapi.yaml`** (OpenAPI 3.1, 80 operations = every route the server registers). It is **generated**: `npm run openapi` runs `scripts/generate-openapi.ts`, which holds one table row per route (method, path, roles, auth, success responses, extra error statuses).
  - **Requests come from the server's own Zod schemas** (`z.toJSONSchema`), so body fields, enums, limits and query filters cannot drift. Path and query parameters are derived the same way.
  - **Responses** use the hand-written schemas in `scripts/openapi/schemas.ts` (users, vehicles, drivers, off-days, schedule, requisitions with trips/allocations/mileage status, notifications, audit log, dashboards, vehicle options, errors). The standard error responses (401, 403, 422, plus the 404/409/413/429 each route can return) point at the one `Error` schema.
  - Rules Zod expresses only as refinements (for example "a one-time off-day needs a date") are not visible in the generated JSON Schema; the 422 `details` explain them at run time.
- **Tests** (`tests/integration/openapi.test.ts`, 7): the file validates as OpenAPI 3.1 (`@apidevtools/swagger-parser`); the set of registered Express routes equals the set of documented operations in both directions (a new route without an entry fails, and so does a documented route that no longer exists); the committed file equals what the generator produces (so a schema change without `npm run openapi` fails); and real responses validate against the documented schemas with Ajv (health, login, me, error bodies for 401/404/422, requisition create/list/admin detail/admin list/vehicle options/trip completion, vehicles, users, notifications, unread count, both dashboards, audit log, schedule lookup).
- `tests/helpers/routes.ts` lists the routes of an Express 5 router (used by the coverage test).
- New dev dependencies: `yaml`, `ajv`, `@apidevtools/swagger-parser`. The plan names `swagger-cli validate`; it only supports OpenAPI 3.0 and is deprecated, so `swagger-parser` does the same job in the test run.

Deviations / notes:

- Responses of the slip endpoints and the three mileage lists are documented only as "an object" (`Slip`, `MileageList`); their payloads follow §15 and are not pinned field by field here. Tighten them when the frontend cut-over (Step 23) needs typed slips.
- Not generated from `zod-to-openapi` (not Zod 4 ready); `z.toJSONSchema` from Zod itself is used instead.

## Step 23 — Frontend cut-over — 2026-11-30

- The React app runs on the API in twelve sub-steps (`docs/STEP_23_FRONTEND_CUTOVER_PLAN.md`, commits `Step 23.N`). Server state is read and changed through TanStack Query; the access token lives in memory and the refresh cookie is httpOnly. No `localStorage` data store is left in `frontend/src` (`grep -rn localStorage frontend/src` finds only a comment in `shared/api/client.ts`).
- 23.12 removed the last leftovers: `useLocalStorageCollection`, `storageKeys`, `useRequisitions` (an empty localStorage list), `useLegacyUsers`.
- Browser journeys: `frontend/e2e/` (Playwright, `npm run e2e`) has one spec per role of §21 item 7, against the real API and `sust_transit_test`; see `frontend/e2e/README.md`.

Deviations / notes:

- **The five journeys have been written but not run.** The authoring environment could not download a Playwright browser or start MySQL, so the selectors and request shapes were checked against the component source and the OpenAPI file, not executed. The first `npm run e2e` on a machine with Docker is the real check; expect to adjust some locators. The step is not fully done until the five specs pass.
- The specs prepare data through the API and drive the role's own screens in the browser. The long requisition form is not driven; the Transport Office steps inside the applicant journey are API calls.
- The staff requisition view no longer shows the requester's signature: the requisition API does not expose another user's signature (it appears on the slips), and the old lookup returned an empty list, so the block always read "No signature on file".
- A Department Head's dashboard is the applicant dashboard, shown inside the admin layout at `/admin`.
- "Pending Requisitions" on the Transport dashboards is the caller's own queue (as Step 20 documented), so it differs from the old prototype whenever the other queue is non-empty.

## Step 24 — Hardening, jobs and performance — 2026-11-30

### 24.0 Repository layout

- The backend had been committed under `.github/backend/`, while the plan, the CI workflow (`working-directory: backend`), the Render/Vercel settings and every document say `backend/`. It now lives in `backend/` (a pure rename, no file changed). `server-ci.yml` started to match its own `paths` filter again. The Step 23 progress entry that sat in `step-23-progress-entry.md` at the repo root was moved into this file.

### 24.1 Scheduled jobs (Part 1 §19.3)

- `modules/maintenance/maintenance.service.ts`: `purgeExpiredOtpChallenges`, `purgeExpiredRefreshTokens`, `runAuthCleanup`, and `runCleanup(task)` (`all` | `auth` | `files`, the file part being Step 21's `purgeOrphanFiles`). Deletes run in batches of 1000 (`DELETE … LIMIT ?`, at most 50 batches per table per run) with bound parameters. Two overlapping calls for the same task share one run.
- `jobs/scheduler.ts` (`node-cron`, time zone `Asia/Dhaka`, `noOverlap`): `auth-cleanup` daily 03:00, `file-cleanup` daily 03:30. `server.ts` starts them unless `NODE_ENV=test` or `JOBS_ENABLED=false`, and stops them in the graceful shutdown. A failing run is logged, never thrown.
- `POST /internal/cleanup[?task=all|auth|files]` for a host that sleeps. It needs `Authorization: Bearer <CLEANUP_TOKEN>` (compared with `timingSafeEqual` over SHA-256 digests) and answers `404` when `CLEANUP_TOKEN` is empty, so the endpoint does not exist until it is configured. `CLEANUP_TOKEN` must be 32+ characters when set. Documented in `openapi.yaml` (81 operations).
- `.github/workflows/cleanup.yml` calls it every day at 03:17 Dhaka time (retries for the cold start; secrets `API_URL`, `CLEANUP_TOKEN`).
- Tests: `tests/integration/maintenance.test.ts` (22), `tests/unit/scheduler.test.ts` (6), `tests/unit/maintenanceEnv.test.ts` (3).

Deviations / notes:

- **Revoked refresh tokens are kept until they expire.** Part 2 says "expired/revoked". Presenting a revoked token is how a replayed token is detected and its family revoked (§8.4); deleting revoked rows early would make a stolen token look merely unknown. The purge is therefore by `expires_at`; logged-out sessions disappear when their 14 days are over.
- **An expired OTP challenge is kept until its send window has also passed.** `otp_challenges` carries the per-email send counter (§8.2, 5 sends per hour; migration 007). Deleting a row 10 minutes after expiry would reset the counter and let a caller get past the hourly cap. The purge needs `expires_at < now` **and** `COALESCE(send_window_started_at, last_sent_at) < now - 1 h`.
- The lazy purge at login (the other option of Part 2) was not added: the endpoint plus the GitHub Actions call covers a sleeping host without putting deletes on the login path.

### 24.2 Security review checklist (Part 2 Step 24, item 2) - 2026-11-30

Each item was checked against the code and, where it could be, against a running MySQL 8 (full suite before and after).

| Item                                                     | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rate limits on all auth routes                           | **Gap found and fixed.** `register`, `otp/verify`, `otp/resend` and `login` already had their own limiter. `/auth/refresh` and `/auth/logout` had only the global one, as had `/internal/cleanup`. Added `sessionLimiter` (300 per 15 min per IP, shared by refresh and logout; generous because every page load of every user behind a campus address refreshes the session) and `cleanupLimiter` (20 per 15 min per IP, counted before the token is looked at, so a hidden endpoint still cannot be hammered).                                                                                                                                                                                                                                                                                                                      |
| `helmet`                                                 | `helmet()` defaults, `x-powered-by` off. Already tested (`app.test.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| CORS exact origins                                       | `CLIENT_ORIGIN` must be a list of exact origins (no path, no trailing slash, no `*`), `credentials: true`; other origins get no CORS headers. Tested.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `OTP_DEV_ECHO=false`, `COOKIE_SECURE=true` in production | Enforced at start-up (`env.ts`, tested in `env.test.ts`): the app refuses to boot otherwise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| No secrets in git                                        | Searched the whole history (`git log --all -p`) for key patterns (Brevo, AWS, GitHub, `sk-`, private keys, DSN passwords) and for committed `.env`, `.pem` and `.key` files: none. `.env.example` is the only env file and holds placeholders. **Finding fixed:** the placeholder `JWT_ACCESS_SECRET=long-random-string-at-least-32-chars` is 37 characters, so it passed the "at least 32" production check and a copied example file would have run with a public signing key. Production now also refuses that placeholder, the test-setup secret, and the DB passwords `change-me` / `root-change-me`.                                                                                                                                                                                                                            |
| `npm audit --omit=dev`                                   | 0 vulnerabilities (2026-11-30).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Upload spoofing tests                                    | Already covered: the type is decided from the bytes, never from the file name or the claimed type (`signature.test.ts`: wrong label, PDF inside an image data URL, text as an image; `requisitions.lifecycle.test.ts`: `<script>` named `evil.pdf` with a PDF type gets 422 and leaves nothing on disk); size limits answer 413; random server-side names; `fileStore.test.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| IDOR tests for every `:id` route                         | New `tests/integration/security.test.ts`. A guard test lists every registered route that has an id in its path (38, `GET /files/:id` aside, which has its own matrix in `filesAccess.test.ts`) and fails when one has no attack in the table, so a new route cannot ship untested. Every route is called by an outsider (another applicant, and a Department Head of another department for the requisition routes); the answer must be 403 or 404 and a snapshot of every data table must be identical afterwards. For the requisition routes an applicant is allowed to call, the answer for a real requisition they do not own must equal the answer for a number that does not exist (no existence leak). The owner is checked not to be locked out; malformed ids (including SQL fragments) never give a 500. No IDOR was found. |
| SQL only through Knex bindings                           | Every `raw`/`whereRaw` in `src` and `scripts` was read: values are bound. The only template literals that build SQL are `deleteInBatches` (`${sql} LIMIT ?`, where `sql` is a constant inside `maintenance.service.ts`), the recommender inbox (`IN (?, ?, ...)`, one placeholder per scope name) and static migrations.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Notes:

- The global limiter is 300 requests per **minute** per IP (`GLOBAL_RATE_LIMIT`), not per 15 minutes as the "e.g." in Part 1 §8.5 suggests. It is kept: a campus shares few addresses, and the sensitive routes have their own, stricter limits.
- A burst of 300 calls to `/auth/refresh` hits the global limit first, so the two new limiters are tested on a small app of their own, and a second test checks by function identity that each route really has its limiter as its first handler.
- The seed tests that simulate production (`directory.test.ts`) now set a non-placeholder secret and database password, as production requires.
- `OTP_DEV_ECHO` and the cookie flags are still the operator's to set; `docs/RUNBOOK.md` (Step 25) must say so.

### 24.3 Performance pass (Part 2 Step 24, item 3) - 2026-11-30

Scaled to the real size of the system. The plan's 10,000-requisition seed was not needed: the university has a few dozen vehicles and a few thousand requisitions a year, so a **4,000-requisition** load (12,000 notifications, 20,000 audit rows, 20 vehicles, 60 applicants, 6 heads) is already more than a year of data. `scripts/perf/seed.sql` builds it in a scratch database; `npm run perf:profile` calls the real services, times each scenario (warm run) and runs `EXPLAIN` on every SELECT they issue, flagging full scans, filesorts and temporary tables. It refuses to run unless `DB_NAME` ends in `_perf`.

Results (MySQL 8, 4,000 requisitions, warm):

| Endpoint (query)                                      | Before                                | After                                                                             |
| ----------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------- |
| Transport queue, `tab=all`, `tab=approved`, search    | 9-24 ms                               | unchanged (see notes)                                                             |
| Notifications list, unread list, unread count         | 1-3 ms                                | unchanged, index `ix_notif_recipient`                                             |
| Applicant's own list, both dashboards                 | 4-8 ms                                | unchanged, index `ix_req_requester`                                               |
| Recommender inbox / history (about 666 rows)          | 2 ms / 57 ms                          | unchanged                                                                         |
| Allocation guard (all allocations on one date)        | full scan of `allocations`            | **`ix_alloc_date`**, 33 rows instead of 2,333                                     |
| `GET /audit-logs`, default list / date range / action | 18 / 14 / 19 ms, full scan + filesort | **3 / 2 / 6 ms** with `ix_audit_created` (action-only is still a scan, see notes) |

Every endpoint answers in well under the 300 ms goal (the slowest, the head's 666-row history, takes 57 ms). The first call after a cold start can take a few hundred ms because the connection pool is empty; that is connection setup, not query cost.

- **Migration `010_perf_indexes`** adds the only two indexes the review found missing: `ix_alloc_date (alloc_date, start_time)` on `allocations` (Part 1 §10.2 only has the per-vehicle index, which cannot answer "everything on this date"; the guard runs inside the allocation transaction) and `ix_audit_created (created_at)` on `audit_logs` (the fastest-growing table, sorted by time). The other queries already use the §10.2 indexes.

Notes / decisions:

- **The queue and `tab=all` listings scan `requisitions` (about 3,900 rows, 17-24 ms).** The status filter is a list of statuses sorted by date, so no single index serves both; at tens of thousands of rows it is still tens of milliseconds. Revisit with a `(status, created_at)` rewrite only if the table passes about 50,000 rows. The free-text search (`LIKE '%..%'`) can never use an index; it is also fine at this size.
- **`GET /audit-logs?action=` alone still scans.** It is a rare Super Admin filter; add `(action, created_at)` if it becomes common. Entity and actor filters are indexed.
- **"Paginate everything unbounded" was applied selectively.** Already paged: the Transport Office list, users, notifications, mileage lists and the audit log. Left unpaged on purpose: drivers, vehicles, off-days and the schedule (tens of rows), the head's inbox (only requisitions waiting for that head) and a user's own requisitions. The head's **"Recommended by me"** list (`/recommender/history`) is also unpaged: the frontend page renders the whole list, so a server-side limit would silently hide older entries, and a head with 666 entries answers in 57 ms. Add paging together with a "load more" control in the frontend when a head approaches about 1,500 entries.
- `EXPLAIN` flags on tiny tables (`files`, `mileage_entries`, student-transport tables, 20 vehicles) are ignored: the optimizer scans a table of a few rows regardless of indexes.

### 24.4 Backups (Part 2 Step 24, item 4) - 2026-11-30

Full procedure, secrets and the restore test: `docs/BACKUP.md`.

- `scripts/backup.sh` (`npm run backup`): `mysqldump` with `--single-transaction` (a consistent snapshot without locking), `--hex-blob` (the `file_blobs` bytes survive as text), and `--column-statistics=0 --no-tablespaces --set-gtid-purged=OFF` so a MySQL 8 client works against TiDB. Plus `tar` of `UPLOAD_DIR` when `STORAGE_DRIVER=disk`. Writes a `.sha256` file, creates files with mode 0600, passes the password through `MYSQL_PWD` (never on the command line), removes a half-written dump if anything fails, checks that the dump ends with mysqldump's completion line, and deletes local backups older than `BACKUP_KEEP_DAYS` (14).
- **Encryption.** With `BACKUP_PASSPHRASE` set, every file is encrypted with GnuPG (AES-256, authenticated). The repository is public and the artifact of a public repository can be downloaded by any GitHub user, while the dump holds emails, phone numbers and signature images, so the scheduled job refuses to run without a passphrase.
- `scripts/restore.sh` (`npm run restore -- <dump>`): reads the whole dump (decrypting it) and checks that it is complete **before** touching the database, refuses a target that already has tables (`RESTORE_FORCE=1` overrides), loads it, prints the row count of every table, and optionally unpacks the uploads archive. `scripts/lib/db-env.sh` is the shared part (settings from the environment or `.env`; `DB_SSL=true` gives `--ssl-mode=VERIFY_IDENTITY`).
- `.github/workflows/backup.yml`: every day at 02:41 Dhaka time and on demand; installs the MySQL client, dumps with `DB_SSL=true`, encrypts, uploads one artifact kept for 30 days. Secrets `BACKUP_DB_HOST`, `BACKUP_DB_PORT`, `BACKUP_DB_USER`, `BACKUP_DB_PASSWORD`, `BACKUP_DB_NAME`, `BACKUP_PASSPHRASE`; the job stops with a message if one is missing.
- **Restore test, run on a small database** (2 users, a requisition with Bangla text, a blob with NUL, quote and backslash bytes, a JSON audit row, one upload file): backup, encrypted restore into an empty database, then `CHECKSUM TABLE` on all 25 tables: **identical**; blob byte-for-byte equal; text, JSON and the upload intact. Refused without touching the target: wrong passphrase, missing passphrase, truncated dump, non-empty target. A failed dump (wrong password) left no file behind. These were run by hand; no automated test was added because the scripts need a MySQL client and a real dump to mean anything, and the checks above are exactly what the restore test in `BACKUP.md` repeats.

Notes:

- **Not tested here:** the GitHub Actions run itself and a connection to TiDB Cloud (no access from this environment). First time: run the workflow by hand ("Run workflow"), download the artifact and do the restore test from `BACKUP.md` with it. Check that TiDB Cloud Starter accepts connections from GitHub's runners; if you have set an IP allow-list on the cluster, the job cannot connect.
- Sessions (`refresh_tokens`), OTP challenges and idempotency keys are in the dump too; they are short-lived and harmless after a restore (users log in again).
- A restored backup is as old as its dump: anything written after 02:41 that day is lost. That is the accepted recovery point for a system of this size.
