import { z } from "zod";
import { CLEANUP_TASKS } from "./maintenance.service.js";

/** `?task=` picks one part of the cleanup; the default runs everything. */
export const cleanupQuery = z.strictObject({
  task: z.enum(CLEANUP_TASKS).default("all"),
});
