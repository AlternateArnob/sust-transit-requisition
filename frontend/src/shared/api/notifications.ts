import type { AppNotification } from "@/types";

import { apiRequest } from "./client";
import type { PageMeta } from "./users";

// `/notifications` (Part 1 §12.16). The server creates every notification; the client only lists
// the signed-in user's own, marks them read and polls the unread count.

export interface NotificationPage {
  data: AppNotification[];
  meta: PageMeta;
}

export interface UnreadCount {
  count: number;
  /** Unread "needs your recommendation" items; always 0 for anyone but a Department Head. */
  recommendationsCount: number;
}

export const listNotifications = (page = 1, pageSize = 20): Promise<NotificationPage> =>
  apiRequest<NotificationPage>("/notifications", { query: { page, pageSize } });

export const getUnreadCount = (): Promise<UnreadCount> =>
  apiRequest<UnreadCount>("/notifications/unread-count");

export const markNotificationRead = (id: string): Promise<AppNotification> =>
  apiRequest<AppNotification>(`/notifications/${id}/read`, { method: "POST" });

export const markAllNotificationsRead = (): Promise<void> =>
  apiRequest<void>("/notifications/read-all", { method: "POST" });
