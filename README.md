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

Never commit a real `.env`. The `.env.example` files hold placeholders only.
