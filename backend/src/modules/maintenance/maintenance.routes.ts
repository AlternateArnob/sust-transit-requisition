import { createHash, timingSafeEqual } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { env } from "../../config/env.js";
import { notFound, unauthenticated } from "../../errors/AppError.js";
import { cleanupLimiter } from "../../middleware/rateLimit.js";
import { validate } from "../../middleware/validate.js";
import { cleanupQuery } from "./maintenance.schemas.js";
import { runCleanup } from "./maintenance.service.js";

// `POST /internal/cleanup` (Part 2 Step 24). Not a user route: it has no login, only a shared
// secret, and exists so a scheduled GitHub Actions job can do the housekeeping while the free
// host is asleep and node-cron is not running.

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

/**
 * Hides the endpoint when no CLEANUP_TOKEN is configured (it answers 404 like any unknown path),
 * and otherwise requires `Authorization: Bearer <CLEANUP_TOKEN>`. Hashing both sides first gives
 * `timingSafeEqual` equal-length inputs, so neither the length nor the content leaks through timing.
 */
export const requireCleanupToken: RequestHandler = (req, _res, next) => {
  if (env.CLEANUP_TOKEN === "") throw notFound();
  const [scheme, token, ...rest] = (req.get("authorization") ?? "").split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token || rest.length > 0) throw unauthenticated();
  if (!timingSafeEqual(digest(token), digest(env.CLEANUP_TOKEN))) throw unauthenticated();
  next();
};

export const internalRouter = Router();

internalRouter.post(
  "/cleanup",
  cleanupLimiter,
  requireCleanupToken,
  validate({ query: cleanupQuery }),
  async (req, res) => {
    const { task } = req.query as unknown as { task: "all" | "auth" | "files" };
    res.json(await runCleanup(task));
  },
);
