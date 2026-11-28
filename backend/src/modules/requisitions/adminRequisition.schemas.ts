import { z } from "zod";
import { APPLICATION_STATUSES, REQUISITION_TYPES } from "../../config/constants.js";
import { calendarDate } from "../../http/fields.js";
import { paginationShape } from "../../http/pagination.js";

export const ADMIN_TABS = ["queue", "approved", "rejected", "all"] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

/** `GET /admin/requisitions` (Part 1 §12.9, §7.3). */
export const adminListQuery = z
  .strictObject({
    tab: z.enum(ADMIN_TABS).default("queue"),
    type: z.enum(REQUISITION_TYPES).optional(),
    status: z.enum(APPLICATION_STATUSES).optional(),
    from: calendarDate().optional(),
    to: calendarDate().optional(),
    q: z.string().trim().max(100).optional(),
    ...paginationShape,
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ["to"],
    message: "`to` must not be before `from`.",
  });

export type AdminListQuery = z.output<typeof adminListQuery>;
