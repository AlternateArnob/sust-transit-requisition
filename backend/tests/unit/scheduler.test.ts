import cron from "node-cron";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runCleanup = vi.hoisted(() => vi.fn());
const schedule = vi.hoisted(() => vi.fn());

vi.mock("../../src/modules/maintenance/maintenance.service.js", () => ({ runCleanup }));
vi.mock("node-cron", async (importOriginal) => {
  const original = await importOriginal<typeof import("node-cron")>();
  return { ...original, default: { ...original.default, schedule } };
});

const { JOBS, JOB_TIMEZONE, startScheduledJobs } = await import("../../src/jobs/scheduler.js");

type Handler = () => Promise<void>;
let handlers: Handler[];
let destroy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  runCleanup.mockReset();
  schedule.mockReset();
  handlers = [];
  destroy = vi.fn();
  schedule.mockImplementation((_expression: string, handler: Handler) => {
    handlers.push(handler);
    return { destroy };
  });
});

describe("scheduled jobs", () => {
  it("uses valid cron expressions in the Asia/Dhaka business day", () => {
    expect(JOB_TIMEZONE).toBe("Asia/Dhaka");
    for (const job of JOBS) expect(cron.validate(job.expression)).toBe(true);
  });

  it("schedules the daily token purge and the nightly orphan-file cleanup", () => {
    expect(JOBS.map((job) => [job.name, job.task])).toEqual([
      ["auth-cleanup", "auth"],
      ["file-cleanup", "files"],
    ]);
  });

  it("registers every job without overlap and in the business time zone", () => {
    startScheduledJobs();
    expect(schedule).toHaveBeenCalledTimes(JOBS.length);
    for (const [index, job] of JOBS.entries()) {
      expect(schedule.mock.calls[index]).toMatchObject([
        job.expression,
        expect.any(Function),
        { name: job.name, timezone: "Asia/Dhaka", noOverlap: true },
      ]);
    }
  });

  it("runs the matching cleanup task on each tick", async () => {
    runCleanup.mockResolvedValue({});
    startScheduledJobs();
    for (const handler of handlers) await handler();
    expect(runCleanup.mock.calls.map(([task]) => task)).toEqual(["auth", "files"]);
  });

  it("logs a failing run instead of throwing, and keeps running", async () => {
    runCleanup.mockRejectedValueOnce(new Error("database is down")).mockResolvedValue({});
    startScheduledJobs();
    const [first] = handlers;
    await expect(first!()).resolves.toBeUndefined();
    await expect(first!()).resolves.toBeUndefined();
    expect(runCleanup).toHaveBeenCalledTimes(2);
  });

  it("returns a function that destroys every task", async () => {
    const stop = startScheduledJobs();
    await stop();
    expect(destroy).toHaveBeenCalledTimes(JOBS.length);
  });
});
