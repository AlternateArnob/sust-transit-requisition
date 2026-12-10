import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import * as api from "@/shared/api/directoryAdmin";

const KEY = ["directory-admin", "authorities"] as const;

/**
 * Approval authorities (one page of `/directory/authorities`, history included) and what the Super
 * Admin can do with them. The server enforces every rule; its message reaches the caller as the
 * thrown `ApiError`. A change can turn an account into a head or back into an applicant, so the
 * account list and the requisition lists are refreshed too.
 */
export default function useAuthorities(params: api.AuthorityListParams = {}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...KEY, params],
    queryFn: () => api.listAuthorities(params),
    placeholderData: keepPreviousData,
  });
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: KEY }),
      queryClient.invalidateQueries({ queryKey: ["users"] }),
      queryClient.invalidateQueries({ queryKey: ["requisitions"] }),
      queryClient.invalidateQueries({ queryKey: ["directory-admin", "people"] }),
    ]);
  };

  const assign = useMutation({ mutationFn: api.assignAuthority, onSuccess: refresh });
  const revoke = useMutation({ mutationFn: api.revokeAuthority, onSuccess: refresh });

  return {
    authorities: query.data?.data ?? [],
    meta: query.data?.meta,
    isLoading: query.isLoading,
    error: query.error,
    assign: assign.mutateAsync,
    revoke: revoke.mutateAsync,
  };
}
