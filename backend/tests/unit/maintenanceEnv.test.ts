import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "../../src/config/env.js";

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

describe("maintenance settings in parseEnv", () => {
  it("turns the jobs on and the cleanup endpoint off by default", () => {
    const env = parseEnv(valid);
    expect(env.JOBS_ENABLED).toBe(true);
    expect(env.CLEANUP_TOKEN).toBe("");
  });

  it("accepts JOBS_ENABLED=false", () => {
    expect(parseEnv({ ...valid, JOBS_ENABLED: "false" }).JOBS_ENABLED).toBe(false);
    expect(issuesFor({ ...valid, JOBS_ENABLED: "no" }).join("\n")).toContain("JOBS_ENABLED");
  });

  it("requires a CLEANUP_TOKEN of at least 32 characters when one is set", () => {
    expect(issuesFor({ ...valid, CLEANUP_TOKEN: "short" }).join("\n")).toContain("CLEANUP_TOKEN");
    expect(issuesFor({ ...valid, CLEANUP_TOKEN: "c".repeat(31) }).join("\n")).toContain(
      "CLEANUP_TOKEN",
    );
    expect(issuesFor({ ...valid, CLEANUP_TOKEN: "c".repeat(32) })).toEqual([]);
    expect(issuesFor({ ...valid, CLEANUP_TOKEN: "" })).toEqual([]);
  });
});
