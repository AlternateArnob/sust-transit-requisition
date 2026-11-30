import type { AppNotification } from "@/types";

/**
 * Where a notification opens for the signed-in role, or `null` when it has no page. The server
 * only decides who gets a notification; which screen shows it is a routing question for the client.
 * A Department Head's "needs your recommendation" pings go to the recommender; their other pings
 * are about their own requisitions.
 */
export function notificationTarget(notification: AppNotification, role: string): string | null {
  if (notification.linkType === "requisition" && notification.linkId) {
    const id = notification.linkId;
    if (role === "Applicant") return `/my-requisitions?open=${id}`;
    if (role === "DepartmentHead") {
      const needsRecommendation =
        notification.type === "New Requisition" || notification.type === "Resubmission";
      return needsRecommendation ? `/admin/recommender/${id}` : `/my-requisitions?open=${id}`;
    }
    return "/admin/requisitions";
  }
  if (notification.linkType === "user")
    return role === "Applicant" ? "/profile-setup" : "/admin/users";
  return role === "Applicant" ? "/dashboard" : null;
}
