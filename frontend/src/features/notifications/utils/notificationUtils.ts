import { PATHS, pathTo } from "@/app/paths";
import { isApplicant, isDepartmentHead } from "@/shared/utils/permissions";
import type { AppNotification, UserRole } from "@/types";

/**
 * Where a notification opens for the signed-in role, or `null` when it has no page. The server
 * only decides who gets a notification; which screen shows it is a routing question for the client.
 * A Department Head's "needs your recommendation" pings go to the recommender; their other pings
 * are about their own requisitions.
 */
export function notificationTarget(notification: AppNotification, role: UserRole): string | null {
  if (notification.linkType === "requisition" && notification.linkId) {
    const id = notification.linkId;
    if (isApplicant(role)) return pathTo.openMyRequisition(id);
    if (isDepartmentHead(role)) {
      const needsRecommendation =
        notification.type === "New Requisition" || notification.type === "Resubmission";
      return needsRecommendation ? pathTo.recommenderRequisition(id) : pathTo.openMyRequisition(id);
    }
    return PATHS.requisitions;
  }
  if (notification.linkType === "user") return isApplicant(role) ? PATHS.profileSetup : PATHS.users;
  return isApplicant(role) ? PATHS.dashboard : null;
}
