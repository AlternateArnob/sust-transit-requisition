# Browser journeys (Step 23.12)

One spec per role of Part 1 §21 item 7: `applicant`, `department-head`, `in-charge`,
`administrator`, `super-admin`. They run in a real browser against the real API and the MySQL
**test** database. Accounts, fleet and requisitions are prepared through the API
(`helpers/api.ts`) so each spec drives only the screens it is about.

## One-time setup

```bash
mysql -u root -p < backend/scripts/sql/create-databases.sql   # creates sust_transit_test (once)
cd backend && npm ci
cd ../frontend && npm ci && npx playwright install chromium
```

Start a local MailHog (the standalone binary; SMTP on `1025`, HTTP API on `8025`) before each run.

## Run

```bash
cd frontend && npm run e2e
```

`playwright.config.ts` starts both servers itself. The API starts as `npm run db:reset && npm run dev`
with `DB_NAME=sust_transit_test`, so every run begins with a clean database (migrations, directory
units and the three seeded staff accounts) and the local mail driver. Verification codes are read
from the MailHog inbox (`http://localhost:8025`), so MailHog must be running.
Registration needs the university records, so each applicant is first listed in the directory through
the Super Admin API (`addToDirectory` in `helpers/api.ts`). The specs run one after another
in a single worker because they share that database.

## Notes

- Ports 4000 (API) and 5173 (Vite) must be free; the config does not reuse running servers, because
  the run resets the database.
- Do not run it while `npm test` in `backend/` is running: both use `sust_transit_test`.
- The applicant spec drives registration, the code, the profile with the signature, My Requisitions,
  the confirmation slip and My Mileage in the browser. The long requisition form is not driven here;
  it is covered by the unit tests of the payload builder.
