import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import useAuth from "@/features/auth/hooks/useAuth";
import * as requisitionsApi from "@/shared/api/requisitions";
import { isApplicantSide } from "@/shared/utils/permissions";

export const REQUISITION_KEYS = {
  mine: ["requisitions", "mine"] as const,
  nextNumber: ["requisitions", "next-number"] as const,
};

/** Only Applicant and Department Head have `/requisitions/mine`; others would get a 403. */
function useApplicantEnabled(): boolean {
  const { currentUser } = useAuth();
  return Boolean(currentUser && !currentUser.nextStep && isApplicantSide(currentUser.role));
}

/** The signed-in applicant's own requisitions from the server, newest first. */
export default function useMyRequisitions() {
  const queryClient = useQueryClient();
  const enabled = useApplicantEnabled();
  const query = useQuery({
    queryKey: REQUISITION_KEYS.mine,
    queryFn: requisitionsApi.listMyRequisitions,
    enabled,
  });

  const remove = useMutation({
    mutationFn: requisitionsApi.deleteDraft,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: REQUISITION_KEYS.mine }),
  });

  return {
    requisitions: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    deleteDraft: remove.mutateAsync,
  };
}

/** The list and the number preview are stale after a save; the server's answer is the truth. */
export function useInvalidateMyRequisitions() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: REQUISITION_KEYS.mine }),
      queryClient.invalidateQueries({ queryKey: REQUISITION_KEYS.nextNumber }),
    ]);
}

/**
 * Preview of the next application number for the form header, or `undefined` while it loads. It is
 * only a preview: the number the server returns when the application is saved is the real one.
 */
export function useNextApplicationNumber(enabled: boolean): string | undefined {
  const { data } = useQuery({
    queryKey: REQUISITION_KEYS.nextNumber,
    queryFn: requisitionsApi.nextApplicationNumber,
    enabled,
    staleTime: 0,
  });
  return data;
}
