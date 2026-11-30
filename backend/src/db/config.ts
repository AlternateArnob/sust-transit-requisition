import type { Knex } from "knex";
import { env } from "../config/env.js";

/**
 * Pool connections are replaced after about five minutes. Hosted databases (TiDB Cloud, proxies,
 * load balancers) silently drop long-lived or idle connections; recycling means the pool rarely
 * hands out a dead one. The jitter keeps a whole pool from expiring at the same moment.
 */
export const CONNECTION_MAX_LIFETIME_MS = 5 * 60 * 1000;
export const CONNECTION_LIFETIME_JITTER_MS = 30 * 1000;

/** TLS options for `DB_SSL=true`: certificate and host name are verified (TiDB Cloud uses a public CA). */
export function sslOptions(
  enabled: boolean,
): { minVersion: "TLSv1.2"; rejectUnauthorized: true } | undefined {
  return enabled ? { minVersion: "TLSv1.2", rejectUnauthorized: true } : undefined;
}

/** Shared by the app (db/knex.ts) and the Knex CLI (knexfile.ts). */
export const knexConfig: Knex.Config = {
  client: "mysql2",
  connection: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    timezone: env.DB_TIMEZONE,
    dateStrings: true, // DATE / TIME come back as plain "YYYY-MM-DD" / "HH:mm:ss" strings
    charset: "utf8mb4",
    ssl: sslOptions(env.DB_SSL),
    enableKeepAlive: true,
  },
  pool: {
    min: env.DB_POOL_MIN,
    max: env.DB_POOL_MAX,
    maxConnectionLifetimeMillis: CONNECTION_MAX_LIFETIME_MS,
    maxConnectionLifetimeJitterMillis: CONNECTION_LIFETIME_JITTER_MS,
    // `timezone` above only converts JS dates. DEFAULT CURRENT_TIMESTAMP(3), NOW() and friends use
    // the session time zone, so pin it to UTC: the API reads every DATETIME as UTC (db/time.ts).
    afterCreate: (
      connection: { query: (sql: string, done: (error: Error | null) => void) => void },
      done: (error: Error | null, connection: unknown) => void,
    ) => {
      connection.query("SET time_zone = '+00:00'", (error) => done(error, connection));
    },
  },
  migrations: { directory: "./migrations", extension: "ts", loadExtensions: [".ts"] },
  seeds: { directory: "./seeds", extension: "ts" },
};
