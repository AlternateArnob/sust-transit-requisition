# Deployment runbook — SUST Transit Requisition

The exact procedure that took this system from an empty repository to a working
deployment. Written after the fact, so it records what actually happened,
including the two problems that had to be solved along the way.

Read this when you need to re-seed, re-migrate, or rebuild the database.

---

## The stack

| Part | Service | Where it runs | Notes |
| --- | --- | --- | --- |
| Frontend | Vercel | `https://sust-transit-requisition-frontend.vercel.app` | React + Vite, root directory `frontend/` |
| Backend API | Render | `https://sust-transit-api.onrender.com` | Express + TypeScript, root directory `backend/` |
| Database | TiDB Cloud (Starter) | `gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000` | MySQL-compatible, TLS required |
| Email | Brevo | Brevo HTTPS API | `MAIL_DRIVER=brevo`; Render blocks outgoing SMTP |
| Backup + cleanup | GitHub Actions | `main` branch | Nightly dump and housekeeping |

```mermaid
flowchart TD
Browser["Browser"] -->|"same-origin /api/*"| Vercel["Vercel - frontend"]
Vercel -->|"server-side rewrite"| Render["Render - Express API"]
Render -->|"TLS port 4000"| TiDB["TiDB Cloud - MySQL"]
Render -->|"HTTPS API"| Brevo["Brevo - OTP email"]
GH["GitHub Actions"] -->|"mysqldump nightly"| TiDB
GH -->|"POST /internal/cleanup"| Render
```

---

## 1. Connecting to the database

```bash
mysql -h gateway01.ap-southeast-1.prod.aws.tidbcloud.com \
-P 4000 \
-u '423dYXhCcq9bQ2U.sust_app' \
-p \
--ssl-mode=VERIFY_IDENTITY \
--ssl-ca=/etc/ssl/cert.pem \
sust_transit
```

`-p` prompts for the password. `sust_app` can read and write every table but
cannot create foreign keys, so migrations that add an FK need the root user:

```bash
mysql -h gateway01.ap-southeast-1.prod.aws.tidbcloud.com \
-P 4000 \
-u '423dYXhCcq9bQ2U.root' \
-p \
--ssl-mode=VERIFY_IDENTITY \
--ssl-ca=/etc/ssl/cert.pem \
sust_transit
```

> **The username prefix.** TiDB Cloud generates a random tenant prefix per
> account and requires every username to start with it (`423dYXhCcq9bQ2U.`).
> It is not configurable. Read it from the **Connect** dialog rather than
> copying it from a document — a second cluster gets a different prefix.

> **Where the root password comes from.** TiDB Cloud → the instance → **Connect**
> → **Generate Password** (or **Password Settings** on the instance overview
> page). The generated password is shown once and cannot be retrieved later —
> keep it in a password manager. The root user is the only account that can
> create foreign keys, so keep it available for migrations.

### The TiDB user prefix and the user

```sql
CREATE USER '423dYXhCcq9bQ2U.sust_app'@'%' IDENTIFIED BY '<password>';
GRANT ALL PRIVILEGES ON sust_transit.* TO '423dYXhCcq9bQ2U.sust_app'@'%';
FLUSH PRIVILEGES;
```

> Creating the user without the prefix fails with
> *"User name must start with `423dYXhCcq9bQ2U.`"*. That is the tenant rule,
> not a permissions problem.

---

## 2. The database and its collation

```sql
CREATE DATABASE sust_transit CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

`utf8mb4_0900_ai_ci` is the collation every migration uses, and TiDB accepts
it. Creating the database with `utf8mb4_general_ci` also works, but then the
database default and the table collations differ — create it with
`utf8mb4_0900_ai_ci` to match.

A second database is needed for the test suite:

```sql
CREATE DATABASE sust_transit_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

---

## 3. Local configuration

`backend/.env` holds the local connection settings. It is gitignored; never
commit it.

```
DB_HOST=gateway01.ap-southeast-1.prod.aws.tidbcloud.com
DB_PORT=4000
DB_USER=423dYXhCcq9bQ2U.sust_app
DB_PASSWORD="[REDACTED]"
DB_NAME=sust_transit
DB_SSL=true
DB_POOL_MIN=2
DB_POOL_MAX=10
DB_TIMEZONE=Z

JWT_ACCESS_SECRET="[REDACTED]"
JWT_ACCESS_TTL=15m
REFRESH_TOKEN_TTL_DAYS="[REDACTED]"
REFRESH_COOKIE_NAME=sust_rt
COOKIE_SECURE=true
COOKIE_SAMESITE=lax
BCRYPT_COST=12

CLIENT_ORIGIN=https://sust-transit-requisition-frontend.vercel.app
TRUST_PROXY=true

MAIL_DRIVER=brevo
BREVO_API_KEY="[REDACTED]"
MAIL_FROM="SUST Transport <no-reply@your-verified-domain>"

STORAGE_DRIVER=db
UPLOAD_DIR=./uploads
MAX_SIGNATURE_BYTES=1048576
MAX_DOCUMENT_BYTES=5242880

JOBS_ENABLED=true
CLEANUP_TOKEN="[REDACTED]"
SEED_ADMIN_PASSWORD="[REDACTED]"
```

Generate the secrets:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"   # JWT, CLEANUP
openssl rand -base64 36                                                      # BACKUP_PASSPHRASE
```

Two traps that cost time here:

- **`CLIENT_ORIGIN` must be an exact origin** — no trailing slash, no path.
  `https://app.vercel.app/` fails to start the server with
  *"must be an exact origin"*. This is the single most common startup failure.
- **Do not wrap a value in quotes in the Render dashboard.** Render stores the
  literal string, so the quote characters become part of the value and the URL
  no longer parses.

---

## 4. Migrations and seeds

```bash
cd backend
npm ci
npm run migrate
npm run seed
```

Expected:

```
Batch 1 run: 6 migrations
Batch 2 run: 9 migrations
Ran 3 seed files
```

The seed is **idempotent** — it skips any account that already exists, so
re-running it never resets a password that was changed after the first run.

### Migrations that need the root user

Migration 011 adds a foreign key to `users`:

```sql
ALTER TABLE users ADD CONSTRAINT fk_users_directory_person
  FOREIGN KEY (directory_person_id) REFERENCES directory_people(id);
```

If `sust_app` is refused with *"REFERENCES command denied"*, run the
migration as root for that one command. `dotenv` does not override real
environment variables, so a shell variable wins over `.env`:

```bash
DB_USER='423dYXhCcq9bQ2U.root' DB_PASSWORD='<root password>' npm run migrate
```

Afterwards, point the app back at `sust_app`. The app never creates tables, so
`sust_app` is enough for normal runtime.

### Re-seeding without losing real data

`npm run seed` only adds what is missing. It does **not** reset passwords,
does not delete requisitions, and does not touch the directory people you
imported. Run it as often as you like.

To clear test accounts instead (never touches the three privileged ones):

```bash
npm run purge:test-accounts          # dry run: prints counts only
npm run purge:test-accounts -- --yes # actually deletes
```

### Starting from scratch

Only when the database should be empty. This drops everything.

```sql
DROP DATABASE sust_transit;
CREATE DATABASE sust_transit CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

Then `npm run migrate && npm run seed` again.

---

## 5. Two TiDB problems that had to be solved

### 5.1 TiDB rejects several operations in one ALTER TABLE

Migration 007 originally added two columns in a single statement:

```sql
ALTER TABLE otp_challenges
  ADD COLUMN send_count TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER last_sent_at,
  ADD COLUMN send_window_started_at DATETIME(3) NULL AFTER send_count
```

TiDB failed with *"Unknown column 'send_count'"*. TiDB validates a statement
against the schema **before** executing it, so the second column cannot
reference the first one that the same statement adds. The documented rule:

> Multiple operations cannot be completed in a single ALTER TABLE statement.

**The fix** is one operation per statement. Migration 007 now does this, and
all 16 `ALTER TABLE` statements across every migration follow the rule.

### 5.2 TiDB ignores CHECK constraints by default

`directory_people` has a `CHECK` constraint enforcing the profile rules
(`ck_people_profile_fields`). TiDB has CHECK constraints **off by default**
(`tidb_enable_check_constraint`), so it parses and silently drops them —
no error, no warning.

Nothing breaks: the rules are also enforced in the service layer
(`src/domain/directoryRules.ts`) before any write, and that is the tested path.

To get the database-level backstop, set `tidb_enable_check_constraint = ON` in
the TiDB Cloud cluster parameters and add the constraint afterwards:

```sql
ALTER TABLE directory_people ADD CONSTRAINT ck_people_profile_fields CHECK (
  (profile = 'Student' AND department_id IS NOT NULL AND office_id IS NULL
    AND registration_number IS NOT NULL)
OR (profile = 'Teacher' AND department_id IS NOT NULL AND office_id IS NULL
    AND designation_id IS NOT NULL AND registration_number IS NULL)
OR (profile = 'Officer' AND office_id IS NOT NULL AND department_id IS NULL
    AND designation_id IS NOT NULL AND registration_number IS NULL)
);
```

---

## 6. Render (backend)

Dashboard → New → Web Service → connect the GitHub repo.

| Setting | Value |
| --- | --- |
| Root Directory | `backend` |
| Build Command | `npm ci && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/v1/health` |
| Instance Type | Free |

Render injects `PORT=10000`. Leave `PORT` unset or set it to `10000` — do
not set `4000`.

Environment variables are listed in section 3. The ones that must be right:

- **`STORAGE_DRIVER=db`** — Render's filesystem is ephemeral. With `disk`,
  every uploaded signature and supporting document is lost on each deploy.
- **`COOKIE_SAMESITE=lax`** — not `none`.
- **`DB_SSL=true`** — TiDB requires TLS.
- **`CLIENT_ORIGIN`** — the exact Vercel origin, no trailing slash.

### The free tier sleeps

Render spins down a Free service after 15 minutes without traffic and takes
about a minute to wake. `node-cron` does not run while it sleeps, which is
why the GitHub cleanup job exists.

---

## 7. Vercel (frontend)

Add the project, set **Root Directory** to `frontend`, framework Vite.

Environment variable:

```
VITE_API_BASE_URL=/api/v1
```

**Relative path, not the absolute Render URL.** The refresh token is an
httpOnly cookie with `SameSite=Lax`. With the relative path, `vercel.json`
proxies `/api/*` server-side, so the browser sees a same-origin request and
the cookie is sent. With the absolute Render URL the request becomes
cross-site XHR, the cookie is withheld, and every request returns 401 — the
user logs in and is instantly logged out.

`frontend/vercel.json` rewrites `/api/*` to the Render host. **The destination
must match the actual service name:**

```json
{
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "https://sust-transit-api.onrender.com/api/:path*"
    },
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

After the first Vercel deploy, set `CLIENT_ORIGIN` on Render to the new
domain and redeploy the backend.

---

## 8. GitHub Actions

Repository → Settings → Secrets and variables → Actions.

**For the nightly backup:**

| Secret | Value |
| --- | --- |
| `BACKUP_DB_HOST` | `gateway01.ap-southeast-1.prod.aws.tidbcloud.com` |
| `BACKUP_DB_PORT` | `4000` |
| `BACKUP_DB_USER` | `423dYXhCcq9bQ2U.sust_app` |
| `BACKUP_DB_PASSWORD` | the TiDB password |
| `BACKUP_DB_NAME` | `sust_transit` |
| `BACKUP_PASSPHRASE` | `openssl rand -base64 36` |

**For the daily cleanup:**

| Secret | Value |
| --- | --- |
| `API_URL` | `https://sust-transit-api.onrender.com` |
| `CLEANUP_TOKEN` | the same value as Render's `CLEANUP_TOKEN` |

`CLEANUP_TOKEN` is the only secret needed in two places, and the values must
match exactly. An empty `CLEANUP_TOKEN` disables the endpoint entirely (it
returns 404), and the workflow then fails every day.

**Run both workflows by hand** from the Actions tab. A scheduled workflow that
has never run usually has a broken secret. The backup artifact is
downloadable by anyone if the repository is public, which is why the workflow
refuses to run without a passphrase.

---

## 9. Verification queries

Run in the TiDB Cloud SQL Editor.

```sql
SELECT
(SELECT COUNT(*) FROM information_schema.tables
WHERE table_schema='sust_transit') AS tables,
(SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE
WHERE table_schema='sust_transit' AND REFERENCED_TABLE_NAME IS NOT NULL) AS fks,
(SELECT COUNT(*) FROM knex_migrations) AS migrations,
(SELECT COUNT(*) FROM directory_units WHERE kind='department' AND is_active=1) AS departments,
(SELECT COUNT(*) FROM directory_units WHERE kind='office' AND is_active=1) AS offices,
(SELECT COUNT(*) FROM designations WHERE is_active=1) AS designations,
(SELECT COUNT(*) FROM directory_people) AS people,
(SELECT COUNT(*) FROM approval_authorities) AS authorities,
(SELECT COUNT(*) FROM users) AS users;
```

Expected: 29, 36, 15, 28, 16, 10, 0, 0, 3.

**The one that decides whether requisitions can move:**

```sql
SELECT u.kind, u.name, u.short_code
FROM directory_units u
WHERE u.is_active = 1
AND NOT EXISTS (
  SELECT 1 FROM approval_authorities a
  WHERE a.unit_id = u.id AND a.is_active = 1)
ORDER BY u.kind, u.name;
```

Every row is a unit with no approver. A requisition routed to one waits
forever showing *"Waiting for authority assignment"*. This must be empty for
every unit that receives requisitions before go-live.

**File storage sanity check** — these two counts must stay in step:

```sql
SELECT (SELECT COUNT(*) FROM files) AS files,
       (SELECT COUNT(*) FROM file_blobs) AS blobs;
```

---

## 10. Go-live checklist

- [ ] `npm run migrate` on the hosted database
- [ ] `npm run seed` — the three privileged accounts exist and are active
- [ ] Log in as `superadmin@sust.edu` and **change all three seeded
      passwords** — they all share one password from the seed
- [ ] **Import people** (Super Admin → Import people) — check the preview
      before confirming. Nobody can register until their email is in the
      directory
- [ ] **Assign authorities** (Super Admin → Authorities) — one per unit that
      receives requisitions
- [ ] `npm run purge:test-accounts` as a dry run, then with `-- --yes`
- [ ] Both GitHub Actions workflows run green when triggered by hand
- [ ] A backup has been restored into a scratch database at least once — an
      untested backup is not a backup

### Import people — the CSV format

Columns: `email, full_name, profile, mobile, department, office, designation,
registration_number`

| Profile | Required | Must be empty |
| --- | --- | --- |
| `Student` | `department`, `registration_number` | `office`, `designation` |
| `Teacher` | `department`, `designation` | `office`, `registration_number` |
| `Officer` / `Staff/Officer` | `office`, `designation` | `department`, `registration_number` |

Email domains are exact: `@student.sust.edu` for students, `@sust.edu` for
teachers and staff. Department and office names match a seeded unit by name or
short code, case-insensitively, but only within their own kind.

---

## 11. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Invalid environment configuration: CLIENT_ORIGIN.0` | trailing slash, space, or quotes in the value | Retype it with nothing after the origin |
| `REFERENCES command denied ... for table 'files'` | `sust_app` cannot create foreign keys | Run that migration with the root user |
| `Unknown column 'send_count' in 'otp_challenges'` | TiDB rejects several operations in one ALTER TABLE | Already fixed in migration 007 |
| `Access denied for user ... (using password: 'YES')` | `DB_PASSWORD` says "YES" or the value is empty | Set the real TiDB password in `.env` |
| Frontend loads, every API call 404s | `vercel.json` points at the wrong Render host | Update the rewrite destination and push |
| Login works, then instantly logged out | `VITE_API_BASE_URL` is the absolute Render URL | Use the relative `/api/v1` |
| 403 from the API | `CLIENT_ORIGIN` does not match the browser's origin | Copy it from the browser address bar |
| OTP mail never arrives | Brevo sender not verified, or the account is not approved for sending | Finish the DNS records; check the Brevo transaction log |
| Signatures disappear after a deploy | `STORAGE_DRIVER=disk` on Render | Set `STORAGE_DRIVER=db` |
| First request after idle takes ~60s | Render's free tier is waking up | Expected |
| `SELECT ... FOR UPDATE` behaves oddly | TiDB pessimistic locking differs from MySQL 8 | Run the test suite against TiDB before go-live |
