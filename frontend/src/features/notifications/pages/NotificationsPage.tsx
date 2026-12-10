import { CheckCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";

import ApplicantHeader from "@/app/layout/ApplicantHeader";
import useAuth from "@/features/auth/hooks/useAuth";
import useNotifications from "@/features/notifications/hooks/useNotifications";
import { notificationTarget } from "@/features/notifications/utils/notificationUtils";
import Button from "@/shared/ui/Button";
import Card from "@/shared/ui/Card";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import PageTitle from "@/shared/ui/PageTitle";
import Spinner from "@/shared/ui/Spinner";
import { formatDateTime } from "@/shared/utils/date";
import { isApplicant } from "@/shared/utils/permissions";
import type { AppNotification } from "@/types";

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { notifications, isLoading, error, markAsRead, markAllAsRead } = useNotifications();
  const showApplicantShell = isApplicant(currentUser?.role);

  function handleClick(notification: AppNotification) {
    if (!notification.isRead) markAsRead(notification.id);
    const target = currentUser ? notificationTarget(notification, currentUser.role) : null;
    if (target) navigate(target);
  }

  const body = (
    <div className="space-y-6">
      <PageTitle
        title="Notifications"
        subtitle="New requisitions and account updates"
        actions={
          notifications.some((notification) => !notification.isRead) ? (
            <Button icon={CheckCheck} variant="secondary" onClick={markAllAsRead}>
              Mark all read
            </Button>
          ) : null
        }
      />

      <Card flush className="overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : error ? (
          <ErrorBanner className="m-4" error={error} />
        ) : notifications.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-text-muted">No notifications yet</p>
        ) : (
          notifications.map((notification) => (
            <button
              key={notification.id}
              type="button"
              onClick={() => handleClick(notification)}
              className={`block w-full border-t border-border px-5 py-4 text-left first:border-t-0 hover:bg-surface ${
                notification.isRead ? "bg-white" : "bg-info-bg/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-primary">{notification.type}</p>

                {!notification.isRead && <span className="h-2 w-2 rounded-full bg-error" />}
              </div>

              <p className="mt-1 text-sm text-text">{notification.message}</p>

              <p className="mt-1 text-xs text-text-muted">
                {formatDateTime(notification.timestamp)}
              </p>
            </button>
          ))
        )}
      </Card>
    </div>
  );

  // This page is shared between the admin shell (rendered bare
  // inside AdminLayout's <Outlet>, which already supplies Navbar/Sidebar)
  // and the new top-level /notifications route an Applicant hits
  // directly with no surrounding shell at all. Give Applicants the same
  // self-contained header the other applicant-facing pages already use
  // (ApplicantDashboardPage, MyRequisitionsPage, etc.) so they aren't
  // dropped on an unstyled, nav-less page.
  if (showApplicantShell) {
    return (
      <div className="min-h-screen bg-surface">
        <ApplicantHeader title="Notifications" />

        <main className="mx-auto max-w-4xl space-y-6 px-4 py-10">{body}</main>
      </div>
    );
  }

  return body;
}
