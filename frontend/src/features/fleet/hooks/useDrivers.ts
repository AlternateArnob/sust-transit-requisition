import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import * as driversApi from "@/shared/api/drivers";
import useStaffEnabled from "@/shared/api/useStaffEnabled";

/** Query keys of the fleet lists, shared so a change in one list refreshes the ones it touches. */
export const FLEET_KEYS = {
  drivers: ["drivers"],
  vehicles: ["vehicles"],
  offDays: ["off-days"],
  schedules: ["transport-schedule"],
  lookup: ["schedule-lookup"],
} as const;

/** Drivers from the server, plus the mutations. Conflicts reach the caller as an `ApiError`. */
export default function useDrivers() {
  const queryClient = useQueryClient();
  const enabled = useStaffEnabled();
  const query = useQuery({
    queryKey: FLEET_KEYS.drivers,
    queryFn: driversApi.listDrivers,
    enabled,
  });
  // Deactivating or deleting a driver also changes the vehicle's driver link.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: FLEET_KEYS.drivers }),
      queryClient.invalidateQueries({ queryKey: FLEET_KEYS.vehicles }),
    ]);

  const create = useMutation({ mutationFn: driversApi.createDriver, onSuccess: refresh });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<driversApi.DriverInput> }) =>
      driversApi.updateDriver(id, patch),
    onSuccess: refresh,
  });
  const deactivate = useMutation({ mutationFn: driversApi.deactivateDriver, onSuccess: refresh });
  const activate = useMutation({ mutationFn: driversApi.activateDriver, onSuccess: refresh });
  const remove = useMutation({ mutationFn: driversApi.deleteDriver, onSuccess: refresh });

  return {
    drivers: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    addDriver: create.mutateAsync,
    updateDriver: (id: string, patch: Partial<driversApi.DriverInput>) =>
      update.mutateAsync({ id, patch }),
    deactivateDriver: deactivate.mutateAsync,
    activateDriver: activate.mutateAsync,
    deleteDriver: remove.mutateAsync,
  };
}
