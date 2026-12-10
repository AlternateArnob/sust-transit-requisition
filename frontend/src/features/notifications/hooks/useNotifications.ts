import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import useAuth from "@/features/auth/hooks/useAuth";
import * as api from "@/shared/api/notifications";

const KEYS = {
  all: ["notifications"] as const,
  list: ["notifications", "list"] as const,
  unread: ["notifications", "unread-count"] as const,
};

const POLL_MS = 30_000;

/** Notifications need a finished sign-in; the onboarding token is not accepted on these endpoints. */
function useNotificationsEnabled(): boolean {
  const { currentUser } = useAuth();
  return Boolean(currentUser && !currentUser.nextStep);
}

/** The unread counts, polled. Callers share one query, so the bell and a dashboard cost one request. */
export function useUnreadCount() {
  const enabled = useNotificationsEnabled();
  const result = useQuery({
    queryKey: KEYS.unread,
    queryFn: api.getUnreadCount,
    enabled,
    refetchInterval: POLL_MS,
    staleTime: POLL_MS / 2,
  });
  return {
    unreadCount: result.data?.count ?? 0,
    recommendationsCount: result.data?.recommendationsCount ?? 0,
  };
}

/** The signed-in user's notifications (newest first, as the server sorts them) and read actions. */
export default function useNotifications(options: { listEnabled?: boolean } = {}) {
  const { listEnabled = true } = options;
  const enabled = useNotificationsEnabled();
  const queryClient = useQueryClient();
  const { unreadCount } = useUnreadCount();

  const list = useQuery({
    queryKey: KEYS.list,
    queryFn: () => api.listNotifications(1, 50),
    enabled: enabled && listEnabled,
    refetchInterval: listEnabled ? POLL_MS : false,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: KEYS.all });
  const markOne = useMutation({ mutationFn: api.markNotificationRead, onSuccess: refresh });
  const markAll = useMutation({ mutationFn: api.markAllNotificationsRead, onSuccess: refresh });

  return {
    notifications: list.data?.data ?? [],
    isLoading: list.isLoading,
    error: list.error,
    unreadCount,
    markAsRead: (id: string) => markOne.mutate(id),
    markAllAsRead: () => markAll.mutate(),
  };
}
