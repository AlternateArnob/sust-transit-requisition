import "dotenv/config";
import { z } from "zod";
import { DEFAULT_SEED_ADMIN_PASSWORD } from "./constants.js";

/** "true" / "false" strings -> boolean. Defaults are applied to the parsed boolean. */
const booleanString = z.enum(["true", "false"]).transform((value) => value === "true");

const port = z.coerce.number().int().min(1).max(65535);
const positiveInt = z.coerce.number().int().min(1);

const clientOrigins = z
  .string()
  .min(1)
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(
    z
      .array(
        z.string().refine(
          (origin) => {
            try {
              return new URL(origin).origin === origin;
            } catch {
              return false;
            }
          },
          {
            message:
              "must be an exact origin such as http://localhost:5173 (no path, no trailing slash)",
          },
        ),
      )
      .min(1),
  );

const baseSchema = z.object({
  // --- Server ---
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: port.default(4000),
  API_BASE_PATH: z
    .string()
    .regex(/^\/[A-Za-z0-9_\-/]*$/, "must start with / and contain only letters, digits, - _ /")
    .refine((value) => value === "/" || !value.endsWith("/"), "must not end with /")
    .default("/api/v1"),
  CLIENT_ORIGIN: clientOrigins,
  TRUST_PROXY: booleanString.default(false),

  // --- Database ---
  DB_HOST: z.string().min(1).default("127.0.0.1"),
  DB_PORT: port.default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1),
  DB_POOL_MIN: z.coerce.number().int().min(0).default(2),
  DB_POOL_MAX: positiveInt.default(10),
  DB_TIMEZONE: z.string().min(1).default("Z"),
  /** TLS to the database. TiDB Cloud (and most hosted MySQL) refuses plain connections. */
  DB_SSL: booleanString.default(false),

  // --- Auth ---
  JWT_ACCESS_SECRET: z.string().min(1),
  JWT_ACCESS_TTL: z
    .string()
    .regex(/^\d+[smhd]$/, "must look like 15m, 1h, 30s or 7d")
    .default("15m"),
  REFRESH_TOKEN_TTL_DAYS: positiveInt.max(90).default(14),
  REFRESH_COOKIE_NAME: z.string().min(1).default("sust_rt"),
  COOKIE_SECURE: booleanString.default(false),
  COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  BCRYPT_COST: z.coerce.number().int().min(4).max(20).default(12),
  PASSWORD_MIN_LENGTH: positiveInt.default(8),

  // --- OTP ---
  OTP_LENGTH: z.coerce.number().int().min(4).max(10).default(6),
  OTP_TTL_MINUTES: positiveInt.default(10),
  OTP_MAX_ATTEMPTS: positiveInt.default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).default(60),

  // --- Email ---
  /** `smtp` = Nodemailer (development, Mailhog); `brevo` = Brevo's HTTPS API (production). */
  MAIL_DRIVER: z.enum(["smtp", "brevo"]).default("smtp"),
  BREVO_API_KEY: z.string().default(""),
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: port.default(1025),
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),
  MAIL_FROM: z.string().min(1).default("SUST Transport <no-reply@sust.edu>"),

  // --- Files ---
  /** `disk` = files in UPLOAD_DIR; `db` = file bytes in the `file_blobs` table (hosts with a throw-away disk). */
  STORAGE_DRIVER: z.enum(["disk", "db"]).default("disk"),
  UPLOAD_DIR: z.string().min(1).default("./uploads"),
  MAX_SIGNATURE_BYTES: positiveInt.default(1_048_576),
  MAX_DOCUMENT_BYTES: positiveInt.default(5_242_880),

  // --- Maintenance (Part 2 Step 24) ---
  /** Run the in-process cron jobs (server.ts only; tests never start them). */
  JOBS_ENABLED: booleanString.default(true),
  /**
   * Bearer secret for `POST /internal/cleanup`, called by a scheduled GitHub Actions job because a
   * sleeping free-tier service does not run cron. Empty = the endpoint does not exist (404).
   */
  CLEANUP_TOKEN: z.string().default(""),

  // --- Seed ---
  SEED_ADMIN_PASSWORD: z.string().min(1).default(DEFAULT_SEED_ADMIN_PASSWORD),
});

/** Values that ship in `.env.example` and the test setup: public, so never acceptable in production. */
const PLACEHOLDER_SECRETS = new Set([
  "long-random-string-at-least-32-chars",
  "test-secret-that-is-at-least-32-characters-long",
]);
const PLACEHOLDER_DB_PASSWORDS = new Set(["change-me", "root-change-me"]);

export const envSchema = baseSchema.superRefine((cfg, ctx) => {
  if (cfg.DB_POOL_MIN > cfg.DB_POOL_MAX) {
    ctx.addIssue({
      code: "custom",
      path: ["DB_POOL_MIN"],
      message: "must not be greater than DB_POOL_MAX",
    });
  }
  if (cfg.MAIL_DRIVER === "brevo" && cfg.BREVO_API_KEY.trim() === "") {
    ctx.addIssue({
      code: "custom",
      path: ["BREVO_API_KEY"],
      message: "is required when MAIL_DRIVER=brevo",
    });
  }
  if (cfg.MAIL_DRIVER === "smtp" && cfg.NODE_ENV !== "test" && cfg.SMTP_HOST.trim() === "") {
    ctx.addIssue({
      code: "custom",
      path: ["SMTP_HOST"],
      message:
        "is required when MAIL_DRIVER=smtp (use localhost for the local mail inbox, or set MAIL_DRIVER=brevo)",
    });
  }
  if (cfg.CLEANUP_TOKEN !== "" && cfg.CLEANUP_TOKEN.length < 32) {
    ctx.addIssue({
      code: "custom",
      path: ["CLEANUP_TOKEN"],
      message:
        "must be at least 32 characters when set (or leave it empty to disable the endpoint)",
    });
  }
  if (cfg.COOKIE_SAMESITE === "none" && !cfg.COOKIE_SECURE) {
    ctx.addIssue({
      code: "custom",
      path: ["COOKIE_SECURE"],
      message: "must be true when COOKIE_SAMESITE=none",
    });
  }
  if (cfg.NODE_ENV === "production") {
    if (!cfg.COOKIE_SECURE) {
      ctx.addIssue({
        code: "custom",
        path: ["COOKIE_SECURE"],
        message: "must be true in production (HTTPS only cookies)",
      });
    }
    if (cfg.JWT_ACCESS_SECRET.length < 32) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_ACCESS_SECRET"],
        message: "must be at least 32 characters in production",
      });
    } else if (PLACEHOLDER_SECRETS.has(cfg.JWT_ACCESS_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_ACCESS_SECRET"],
        message: "is the public placeholder from .env.example; generate a random secret",
      });
    }
    if (PLACEHOLDER_DB_PASSWORDS.has(cfg.DB_PASSWORD)) {
      ctx.addIssue({
        code: "custom",
        path: ["DB_PASSWORD"],
        message:
          "is the public placeholder from .env.example / docker-compose; set a real password",
      });
    }
  }
});

export type Env = z.output<typeof envSchema>;

export class EnvValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid environment configuration:\n${issues.map((line) => `  - ${line}`).join("\n")}`);
    this.name = "EnvValidationError";
    this.issues = issues;
  }
}

/** Pure parser (used directly by tests). Throws EnvValidationError with one line per problem. */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  const issues = result.error.issues.map((issue) => {
    const name = issue.path.length > 0 ? issue.path.join(".") : "(env)";
    const missing = issue.code === "invalid_type" && source[String(issue.path[0])] === undefined;
    return `${name}: ${missing ? "is required but missing" : issue.message}`;
  });
  throw new EnvValidationError(issues);
}

/** Parses process.env once; prints a readable message and exits when it is invalid. */
export function loadEnv(): Env {
  try {
    return parseEnv(process.env);
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(
        `\n${error.message}\n\nFix your .env file (see .env.example) and start again.\n`,
      );
      process.exit(1);
    }
    throw error;
  }
}

export const env: Env = loadEnv();
