import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { PATHS } from "@/app/paths";
import useAuth from "@/features/auth/hooks/useAuth";
import useNotifications from "@/features/notifications/hooks/useNotifications";
import { notificationTarget } from "@/features/notifications/utils/notificationUtils";
import Button from "@/shared/ui/Button";
import { formatDateTime } from "@/shared/utils/date";
import { isApplicant } from "@/shared/utils/permissions";
import type { AppNotification } from "@/types";

export default function NotificationBell() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  // The list is read only while the panel is open; the badge count is polled on its own.
  const { notifications, markAsRead, markAllAsRead, unreadCount } = useNotifications({
    listEnabled: isOpen,
  });
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const recent = notifications.slice(0, 8);

  function handleClick(notification: AppNotification) {
    if (!notification.isRead) markAsRead(notification.id);
    setIsOpen(false);
    const target = currentUser ? notificationTarget(notification, currentUser.role) : null;
    if (target) navigate(target);
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className="relative rounded-md p-2 text-white hover:bg-white/10"
        aria-label="Notifications"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>

        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-error px-1 text-[10px] font-medium text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-lg border border-border bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="text-sm font-medium text-text">Notifications</p>

            {unreadCount > 0 && (
              <Button variant="link" size="sm" onClick={markAllAsRead}>
                Mark all read
              </Button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {recent.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-text-muted">No notifications yet</p>
            ) : (
              recent.map((notification) => (
                <button
                  key={notification.id}
                  type="button"
                  onClick={() => handleClick(notification)}
                  className={`block w-full border-b border-border px-4 py-3 text-left last:border-b-0 hover:bg-surface ${
                    notification.isRead ? "" : "bg-info-bg/40"
                  }`}
                >
                  <p className="text-xs font-medium text-primary">{notification.type}</p>
                  <p className="mt-0.5 text-sm text-text">{notification.message}</p>
                  <p className="mt-1 text-xs text-text-muted">
                    {formatDateTime(notification.timestamp)}
                  </p>
                </button>
              ))
            )}
          </div>

          <div className="border-t border-border px-4 py-2 text-center">
            <Button
              variant="link"
              size="sm"
              onClick={() => {
                setIsOpen(false);
                navigate(
                  isApplicant(currentUser?.role) ? PATHS.notifications : PATHS.adminNotifications,
                );
              }}
            >
              See More
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
