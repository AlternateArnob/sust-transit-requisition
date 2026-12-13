# SUST Transit Requisition

Vehicle requisition and allocation system for the SUST Transport Office: applicants request
vehicles, Department / Office Heads recommend, the Transport In-Charge allocates and records mileage,
the Transport Administrator approves and issues slips, and the Super Admin manages the university
directory and accounts.

Live site: <https://official-sust-transit-requisition.vercel.app/>

| Folder      | Contents                                                         |
| ----------- | ---------------------------------------------------------------- |
| `frontend/` | React + TypeScript + Vite web app ([README](frontend/README.md)) |
| `backend/`  | Node.js + Express + MySQL 8 API ([README](backend/README.md))    |
| `docs/`     | Requirements and implementation plans                            |

## Deploy

The production stack is **Vercel** (frontend) + **Render** (backend) +
**TiDB Cloud** (database) + **Brevo** (transactional email). The full
procedure — accounts, environment variables, migrations, seeds, the GitHub
Actions secrets and the verification queries — is in
**[docs/DEPLOYMENT_RUNBOOK.md](docs/DEPLOYMENT_RUNBOOK.md)**.

```bash
# Re-apply the schema and the reference data
cd backend && npm run migrate && npm run seed
```

Both are safe to repeat: the migrations only add what is missing, and the seed
never resets a password that has been changed since the first run.

## Run locally

You need **Node.js 22** (see `.nvmrc`) and a local **MySQL 8** server.

```bash
# 1. Database (once): creates sust_transit, sust_transit_test and the app user
mysql -u root -p < backend/scripts/sql/create-databases.sql

# 2. API on http://localhost:4000
cd backend && cp .env.example .env && npm ci && npm run migrate && npm run seed && npm run dev

# 3. Web app on http://localhost:5173 (in a second terminal)
cd frontend && cp .env.example .env && npm ci && npm run dev
```

After that one-time setup, you can start both from the repo root in one terminal:

```bash
npm install          # once: installs the root runner (concurrently)
npm run dev          # or: npm start — API on :4000 and web app on :5173
```

Never commit a real `.env`. The `.env.example` files hold placeholders only.
