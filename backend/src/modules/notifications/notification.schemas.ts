import { z } from "zod";
import { paginationShape } from "../../http/pagination.js";

/** `GET /notifications`: own notifications, newest first (Part 1 §12.15). */
export const notificationListQuery = z.strictObject({
  ...paginationShape,
  // Query values are strings; "false" must not turn into true.
  unreadOnly: z
    .enum(["true", "false"], "unreadOnly must be true or false.")
    .default("false")
    .transform((value) => value === "true"),
});

export const notificationIdParams = z.strictObject({
  id: z.uuid("Notification not found."),
});

export type NotificationListQuery = z.output<typeof notificationListQuery>;
