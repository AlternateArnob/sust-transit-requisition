import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import * as api from "@/shared/api/directoryAdmin";

const PEOPLE_KEY = ["directory-admin", "people"] as const;

/**
 * The university records of people (one page of `/directory/people`) and what the Super Admin can
 * do to them. The server enforces every rule; its message reaches the caller as the thrown
 * `ApiError`. A change to a person can change their account, so the account list is refreshed too.
 */
export default function usePeople(params: api.PersonListParams = {}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...PEOPLE_KEY, params],
    queryFn: () => api.listPeople(params),
    placeholderData: keepPreviousData,
  });
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: PEOPLE_KEY }),
      queryClient.invalidateQueries({ queryKey: ["users"] }),
    ]);
  };

  const create = useMutation({ mutationFn: api.createPerson, onSuccess: refresh });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: api.UpdatePersonInput }) =>
      api.updatePerson(id, patch),
    onSuccess: refresh,
  });
  const deactivate = useMutation({
    mutationFn: (id: string) => api.deactivatePerson(id, true),
    onSuccess: refresh,
  });
  const reactivate = useMutation({ mutationFn: api.reactivatePerson, onSuccess: refresh });
  const resetAccount = useMutation({
    mutationFn: ({ id, input }: { id: string; input: api.ResetAccountInput }) =>
      api.resetPersonAccount(id, input),
    onSuccess: refresh,
  });
  const createAccount = useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      api.createPersonAccount(id, password),
    onSuccess: refresh,
  });

  return {
    people: query.data?.data ?? [],
    meta: query.data?.meta,
    isLoading: query.isLoading,
    error: query.error,
    create: create.mutateAsync,
    update: (id: string, patch: api.UpdatePersonInput) => update.mutateAsync({ id, patch }),
    deactivate: deactivate.mutateAsync,
    reactivate: reactivate.mutateAsync,
    resetAccount: (id: string, input: api.ResetAccountInput) =>
      resetAccount.mutateAsync({ id, input }),
    createAccount: (id: string, password: string) => createAccount.mutateAsync({ id, password }),
  };
}
