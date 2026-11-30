import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as usersApi from "@/shared/api/users";
import type { UserListParams } from "@/shared/api/users";

const USERS_KEY = ["users"] as const;

/**
 * Super Admin's account list (one page of `/users`) and the mutations on it. The server enforces
 * every rule (own role, last Super Admin, duplicate email); its message reaches the caller as the
 * thrown `ApiError`.
 */
export default function useUsers(params: UserListParams = {}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...USERS_KEY, params],
    queryFn: () => usersApi.listUsers(params),
    placeholderData: keepPreviousData,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: USERS_KEY });

  const create = useMutation({ mutationFn: usersApi.createUser, onSuccess: refresh });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: usersApi.UpdateUserInput }) =>
      usersApi.updateUser(id, patch),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: usersApi.deleteUser, onSuccess: refresh });

  return {
    users: query.data?.data ?? [],
    meta: query.data?.meta,
    isLoading: query.isLoading,
    error: query.error,
    create: create.mutateAsync,
    update: (id: string, patch: usersApi.UpdateUserInput) => update.mutateAsync({ id, patch }),
    remove: remove.mutateAsync,
  };
}
