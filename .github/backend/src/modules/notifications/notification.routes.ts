import { Router } from "express";
import { authenticate } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./notification.controller.js";
import { notificationIdParams, notificationListQuery } from "./notification.schemas.js";

/** `/notifications/*` (Part 1 §12.15): any signed-in, fully onboarded user, own rows only. */
export const notificationsRouter = Router();
notificationsRouter.use(authenticate());

notificationsRouter.get("/", validate({ query: notificationListQuery }), controller.list);
notificationsRouter.get("/unread-count", controller.unreadCount);
notificationsRouter.post("/read-all", controller.readAll);
notificationsRouter.post("/:id/read", validate({ params: notificationIdParams }), controller.read);
