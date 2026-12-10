import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import useAuth from "@/features/auth/hooks/useAuth";
import * as recommenderApi from "@/shared/api/recommender";
import { getRequisition } from "@/shared/api/requisitions";
import { isDepartmentHead } from "@/shared/utils/permissions";
import type { RejectionReason } from "@/types";

const KEYS = {
  inbox: ["recommender", "inbox"] as const,
  history: ["recommender", "history"] as const,
  count: ["recommender", "count"] as const,
  one: (id: string) => ["recommender", "requisition", id] as const,
};

/** True for a Department Head who has finished onboarding; other roles would get a 403. */
function useHeadEnabled(): boolean {
  const { currentUser } = useAuth();
  return Boolean(currentUser && !currentUser.nextStep && isDepartmentHead(currentUser.role));
}

/** Requisitions waiting for this head, as the server scopes them (oldest first). */
export function useRecommenderInbox() {
  const enabled = useHeadEnabled();
  const query = useQuery({ queryKey: KEYS.inbox, queryFn: recommenderApi.listInbox, enabled });
  return { inbox: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

/** "Recommended by me", most recent first. */
export function useRecommenderHistory() {
  const enabled = useHeadEnabled();
  const query = useQuery({ queryKey: KEYS.history, queryFn: recommenderApi.listHistory, enabled });
  return { history: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

/** Badge number for the navbar: requisitions waiting for this head's recommendation. */
export function useRecommendationsCount(): number {
  const enabled = useHeadEnabled();
  const { data } = useQuery({
    queryKey: KEYS.count,
    queryFn: recommenderApi.inboxCount,
    enabled,
    refetchInterval: 60_000,
  });
  return enabled ? (data ?? 0) : 0;
}

/** One requisition for the review page (heads may read the submitted ones in their scope). */
export function useRecommenderRequisition(id: string | undefined) {
  const enabled = useHeadEnabled() && Boolean(id);
  const query = useQuery({
    queryKey: KEYS.one(id ?? ""),
    queryFn: () => getRequisition(id!),
    enabled,
  });
  return { requisition: query.data, isLoading: query.isLoading, error: query.error };
}

/** Recommend, reject and send back. Each rejects with the server's `ApiError` (403, 404, 409). */
export function useRecommenderActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["recommender"] });

  const recommend = useMutation({
    mutationFn: ({ id, message }: { id: string; message?: string }) =>
      recommenderApi.recommend(id, message),
    onSuccess: refresh,
  });
  const reject = useMutation({
    mutationFn: ({
      id,
      reason,
      remarks,
    }: {
      id: string;
      reason: RejectionReason;
      remarks: string;
    }) => recommenderApi.rejectRequisition(id, reason, remarks),
    onSuccess: refresh,
  });
  const sendBack = useMutation({
    mutationFn: ({ id, remarks }: { id: string; remarks: string }) =>
      recommenderApi.sendBackToApplicant(id, remarks),
    onSuccess: refresh,
  });

  return {
    recommend: recommend.mutateAsync,
    reject: reject.mutateAsync,
    sendBack: sendBack.mutateAsync,
  };
}
