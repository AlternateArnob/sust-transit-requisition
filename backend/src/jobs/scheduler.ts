import cron, { type ScheduledTask } from "node-cron";
import { logger } from "../config/logger.js";
import { runCleanup, type CleanupTask } from "../modules/maintenance/maintenance.service.js";

// In-process scheduled jobs (Part 1 §19.3, Part 2 Step 24). They only run while the process is
// awake. On a host that sleeps (Render free) the same work is done by the scheduled GitHub
// Actions call to `POST /internal/cleanup`, which runs the very same service functions.

/** The business day is Asia/Dhaka (Part 1 §19.3), so "daily" and "nightly" follow it. */
export const JOB_TIMEZONE = "Asia/Dhaka";

export interface JobDefinition {
  name: string;
  /** Standard 5-field cron expression, read in JOB_TIMEZONE. */
  expression: string;
  task: CleanupTask;
}

export const JOBS: readonly JobDefinition[] = [
  // Daily: expired OTP challenges and expired refresh tokens.
  { name: "auth-cleanup", expression: "0 3 * * *", task: "auth" },
  // Nightly: orphan files (a short while after the auth purge so the two never compete).
  { name: "file-cleanup", expression: "30 3 * * *", task: "files" },
];

/**
 * Registers every job and returns a function that stops them (used by graceful shutdown).
 * A failing run is logged and never crashes the process; the next tick tries again.
 */
export function startScheduledJobs(jobs: readonly JobDefinition[] = JOBS): () => Promise<void> {
  const tasks: ScheduledTask[] = jobs.map((job) =>
    cron.schedule(
      job.expression,
      async () => {
        try {
          await runCleanup(job.task);
        } catch (error) {
          logger.error({ err: error, job: job.name }, "Scheduled job failed");
        }
      },
      { name: job.name, timezone: JOB_TIMEZONE, noOverlap: true },
    ),
  );
  logger.info({ jobs: jobs.map((job) => job.name), timezone: JOB_TIMEZONE }, "Scheduled jobs on");

  return async () => {
    await Promise.all(tasks.map((task) => task.destroy()));
  };
}
