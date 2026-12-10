import { defineConfig } from "@playwright/test";

// Browser journeys of the five roles (Part 1 §21 item 7) against a real API and the MySQL test
// database. `npm run e2e` starts both servers itself; see e2e/README.md for the one-time setup.

const API_PORT = 4000;
const WEB_PORT = 5173;

const backendEnv = {
  NODE_ENV: "development",
  PORT: String(API_PORT),
  // The existing test database (created by backend/scripts/sql/create-databases.sql), never the development one.
  DB_NAME: "sust_transit_test",
  CLIENT_ORIGIN: `http://localhost:${WEB_PORT}`,
  JWT_ACCESS_SECRET: "e2e-secret-that-is-at-least-32-characters-long",
  // Codes are emailed only; the specs read them from the local MailHog inbox (e2e/helpers/mail.ts).
  MAIL_DRIVER: "smtp",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1025",
  SEED_ADMIN_PASSWORD: "Admin@123",
  UPLOAD_DIR: "./uploads-e2e",
};

export default defineConfig({
  testDir: "./e2e",
  // The journeys share one database and run in file order.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    acceptDownloads: true,
  },
  webServer: [
    {
      // A clean database with the directory and the three seeded staff accounts, then the API.
      command: "npm run db:reset && npm run dev",
      cwd: "../backend",
      env: backendEnv,
      url: `http://localhost:${API_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npm run dev -- --port ${WEB_PORT} --strictPort`,
      env: { VITE_API_BASE_URL: `http://localhost:${API_PORT}/api/v1` },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
