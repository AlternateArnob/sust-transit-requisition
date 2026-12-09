import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "../../src/config/env.js";
import {
  CONNECTION_LIFETIME_JITTER_MS,
  CONNECTION_MAX_LIFETIME_MS,
  knexConfig,
  sslOptions,
} from "../../src/db/config.js";

const valid = {
  DB_USER: "sust_transit",
  DB_PASSWORD: "change-me",
  DB_NAME: "sust_transit",
  JWT_ACCESS_SECRET: "x".repeat(32),
  CLIENT_ORIGIN: "http://localhost:5173",
  SMTP_HOST: "localhost",
};

function issuesFor(source: Record<string, string>): string[] {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) return error.issues;
    throw error;
  }
  return [];
}

describe("deployment settings in parseEnv", () => {
  it("defaults to local development behaviour (no TLS, SMTP mail, files on disk)", () => {
    const env = parseEnv(valid);
    expect(env.DB_SSL).toBe(false);
    expect(env.MAIL_DRIVER).toBe("smtp");
    expect(env.BREVO_API_KEY).toBe("");
    expect(env.STORAGE_DRIVER).toBe("disk");
  });

  it("accepts the free-tier production values", () => {
    const env = parseEnv({
      ...valid,
      DB_SSL: "true",
      MAIL_DRIVER: "brevo",
      BREVO_API_KEY: "xkeysib-test",
      STORAGE_DRIVER: "db",
    });
    expect(env.DB_SSL).toBe(true);
    expect(env.MAIL_DRIVER).toBe("brevo");
    expect(env.STORAGE_DRIVER).toBe("db");
  });

  it("rejects unknown drivers and non true/false DB_SSL", () => {
    expect(issuesFor({ ...valid, MAIL_DRIVER: "sendgrid" }).join("\n")).toContain("MAIL_DRIVER");
    expect(issuesFor({ ...valid, STORAGE_DRIVER: "s3" }).join("\n")).toContain("STORAGE_DRIVER");
    expect(issuesFor({ ...valid, DB_SSL: "1" }).join("\n")).toContain("DB_SSL");
  });

  it("requires BREVO_API_KEY when MAIL_DRIVER=brevo (also when it is only spaces)", () => {
    expect(issuesFor({ ...valid, MAIL_DRIVER: "brevo" })).toContain(
      "BREVO_API_KEY: is required when MAIL_DRIVER=brevo",
    );
    expect(
      issuesFor({ ...valid, MAIL_DRIVER: "brevo", BREVO_API_KEY: "   " }).join("\n"),
    ).toContain("BREVO_API_KEY");
  });

  it("does not need a Brevo key for the SMTP driver", () => {
    expect(issuesFor({ ...valid, MAIL_DRIVER: "smtp" })).toEqual([]);
  });
});

describe("Knex connection settings", () => {
  it("recycles pooled connections after about five minutes, with a small jitter", () => {
    expect(CONNECTION_MAX_LIFETIME_MS).toBe(5 * 60 * 1000);
    expect(CONNECTION_LIFETIME_JITTER_MS).toBeGreaterThan(0);
    expect(CONNECTION_LIFETIME_JITTER_MS).toBeLessThan(CONNECTION_MAX_LIFETIME_MS);
    expect(knexConfig.pool).toMatchObject({
      maxConnectionLifetimeMillis: CONNECTION_MAX_LIFETIME_MS,
      maxConnectionLifetimeJitterMillis: CONNECTION_LIFETIME_JITTER_MS,
    });
  });

  it("uses TLS 1.2+ with certificate verification only when DB_SSL is on", () => {
    expect(sslOptions(false)).toBeUndefined();
    expect(sslOptions(true)).toEqual({ minVersion: "TLSv1.2", rejectUnauthorized: true });
  });

  it("keeps plain connections for the test database (DB_SSL unset)", () => {
    const connection = knexConfig.connection as { ssl?: unknown; timezone?: string };
    expect(connection.ssl).toBeUndefined();
    expect(connection.timezone).toBe("Z");
  });
});
