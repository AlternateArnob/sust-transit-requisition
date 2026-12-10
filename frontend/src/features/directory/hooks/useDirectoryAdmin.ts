import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import * as api from "@/shared/api/directoryAdmin";

const ADMIN_KEY = ["directory-admin"] as const;

/**
 * Refreshes the management lists and the public name lists the registration and profile screens
 * read, so a new, renamed or switched-off department shows up everywhere.
 */
function useRefresh() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
      queryClient.invalidateQueries({ queryKey: ["directory"] }),
    ]);
  };
}

/** Departments or offices for the management page, and the changes the Super Admin can make. */
export function useUnits(kind: api.UnitKind, filters: Omit<api.UnitListParams, "kind"> = {}) {
  const refresh = useRefresh();
  const query = useQuery({
    queryKey: [...ADMIN_KEY, "units", kind, filters],
    queryFn: () => api.listUnits({ kind, ...filters }),
    placeholderData: keepPreviousData,
  });
  const create = useMutation({ mutationFn: api.createUnit, onSuccess: refresh });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: api.UpdateUnitInput }) =>
      api.updateUnit(id, patch),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: api.deleteUnit, onSuccess: refresh });
  return {
    units: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    create: create.mutateAsync,
    update: (id: number, patch: api.UpdateUnitInput) => update.mutateAsync({ id, patch }),
    remove: remove.mutateAsync,
  };
}

export function useDesignationsAdmin(filters: api.DesignationListParams = {}) {
  const refresh = useRefresh();
  const query = useQuery({
    queryKey: [...ADMIN_KEY, "designations", filters],
    queryFn: () => api.listDesignations(filters),
    placeholderData: keepPreviousData,
  });
  const create = useMutation({ mutationFn: api.createDesignation, onSuccess: refresh });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: api.UpdateDesignationInput }) =>
      api.updateDesignation(id, patch),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: api.deleteDesignation, onSuccess: refresh });
  return {
    designations: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    create: create.mutateAsync,
    update: (id: number, patch: api.UpdateDesignationInput) => update.mutateAsync({ id, patch }),
    remove: remove.mutateAsync,
  };
}

/** The active departments or offices, for a select box. */
export function useUnitOptions(kind: api.UnitKind) {
  const query = useQuery({
    queryKey: [...ADMIN_KEY, "units", kind, { isActive: true }],
    queryFn: () => api.listUnits({ kind, isActive: true }),
  });
  return query.data ?? [];
}

/** The active designations, for a select box. */
export function useDesignationOptions() {
  const query = useQuery({
    queryKey: [...ADMIN_KEY, "designations", { isActive: true }],
    queryFn: () => api.listDesignations({ isActive: true }),
  });
  return query.data ?? [];
}
