# Backend

Node.js 22 LTS · TypeScript · Express · MySQL 8 · Knex · Zod · Vitest + Supertest.

The design is in `BACKEND_IMPLEMENTATION_PLAN.md` (Part 1) and the build order in
`BACKEND_STEP_BY_STEP_PLAN.md` (Part 2). Progress is logged in [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Run locally

You need **Node.js 22** and a local **MySQL 8** server.

```bash
# 1. One time: create the databases (sust_transit, sust_transit_test) and the app user.
#    Edit the password in the file first, then:
mysql -u root -p < backend/scripts/sql/create-databases.sql

# 2. Configure and start the API.
cd backend
cp .env.example .env          # set DB_PASSWORD (same as step 1) and a real JWT_ACCESS_SECRET
npm install
npm run migrate               # create tables
npm run seed                  # directory units, designations and the three staff accounts
npm run dev                   # http://localhost:4000/api/v1/health
```

**Email codes in development.** With `MAIL_DRIVER=smtp` the API sends OTP mail to an SMTP server on
`SMTP_HOST:SMTP_PORT` (`localhost:1025` by default). Run a local mail catcher such as the
[MailHog](https://github.com/mailhog/MailHog) binary (SMTP on `1025`, inbox at
`http://localhost:8025`). Or set `MAIL_DRIVER=brevo` with a `BREVO_API_KEY` to send real mail.

## Scripts

| Script                         | What it does                                                 |
| ------------------------------ | ------------------------------------------------------------ |
| `npm run dev`                  | Start the API with file watching (`tsx watch src/server.ts`) |
| `npm run build`                | Compile to `dist/`                                           |
| `npm start`                    | Run the compiled server                                      |
| `npm run lint`                 | ESLint                                                       |
| `npm run format:check`         | Prettier check (`npm run format` to fix)                     |
| `npm run typecheck`            | `tsc --noEmit`                                               |
| `npm test`                     | Vitest                                                       |
| `npm run migrate`              | Apply migrations                                             |
| `npm run migrate:rollback`     | Roll back the last batch                                     |
| `npm run migrate:rollback:all` | Roll back every migration                                    |
| `npm run seed`                 | Run seeds                                                    |
| `npm run db:reset`             | Roll back everything, migrate, seed. **Development only.**   |

## Layout

`src/modules/*` (routes → controller → service), `src/domain/` (pure business rules, no DB or Express),
`src/services/`, `src/middleware/`, `src/config/`, `migrations/`, `seeds/`, `tests/`.

## Settings for free-tier hosting (Render + TiDB Cloud + Brevo)

Local development needs none of these (the defaults are the local behaviour). On a host whose disk is
wiped on restart, whose outgoing SMTP is blocked and whose database requires TLS, set:

| Variable         | Local default | Hosted value | Why                                                                                    |
| ---------------- | ------------- | ------------ | -------------------------------------------------------------------------------------- |
| `DB_SSL`         | `false`       | `true`       | TLS 1.2+ with certificate verification (TiDB Cloud refuses plain connections).         |
| `MAIL_DRIVER`    | `smtp`        | `brevo`      | Sends OTP mail through Brevo's HTTPS API. Needs `BREVO_API_KEY` and a verified sender. |
| `BREVO_API_KEY`  | empty         | your key     | Required when `MAIL_DRIVER=brevo`; the app refuses to start without it.                |
| `STORAGE_DRIVER` | `disk`        | `db`         | Keeps uploaded file bytes in the `file_blobs` table instead of `UPLOAD_DIR`.           |

Pooled connections are also recycled after about five minutes, so a database that silently drops
idle connections does not hand the app a dead one.

## The university directory

Registration, identity and approval authority come from the directory, which the Super Admin manages
under **People**, **Departments**, **Offices**, **Designations**, **Import people** and
**Authorities**. API reference: [`docs/openapi.yaml`](docs/openapi.yaml). What was built, step by
step, is in [`docs/PROGRESS.md`](docs/PROGRESS.md).

- An account can only be made for a person listed in the directory. The email domain is exact:
  `@student.sust.edu` for students, `@sust.edu` for teachers and staff/officers.
- Self-registration is confirmed with an email code (the SMTP or Brevo settings above). The Super
  Admin can also create an account with a typed first password; its owner must choose their own at the
  first sign-in, and no mailbox is needed.
- Who may recommend a requisition is an **approval authority** on a department or an office, assigned
  under Authorities. A requisition whose unit has no one assigned waits and says so.
- The old `DepartmentHead` role no longer grants anything.

### Before you go live

1. `npm run migrate` on the hosted database.
2. `npm run purge:test-accounts` is a **dry run** that prints counts. Add `-- --yes` to delete the
   Applicant and Department Head accounts that have no directory link, and everything hanging off
   them. It never touches the Super Admin, Transport In-Charge or Transport Administrator accounts,
   or any linked account. Run it yourself, on the database you mean.
3. Import the real records on **Import people** (check the preview first), then assign the
   authorities.

### Leftover clean-ups for a later migration (nothing needs them to work today)

- The identity columns of `users` that the directory replaced (`full_name`, `applicant_profile`,
  `department`, `office`, `designation`, `student_reg_number`): an account linked to a person reads
  them from `directory_people`. Drop them once you have checked that no linked account needs them.
- `users.head_of_department` and `users.head_of_office`, and the `DepartmentHead` role value: no
  longer a way to be a head. They are still read when an account is loaded, and a unit rename still
  rewrites them, so drop them together with the code that touches them.
- `isSustEmail`, in `src/domain/recommendation.ts` (used by `auth.service.ts`) and in the frontend's
  `authUtils.ts` (used by the register page): the domain rule now follows the person's profile, so
  this older check can be removed once nothing relies on it.
