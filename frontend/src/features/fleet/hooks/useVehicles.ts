import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import useStaffEnabled from "@/shared/api/useStaffEnabled";
import * as vehiclesApi from "@/shared/api/vehicles";

import { FLEET_KEYS } from "./useDrivers";

/** Vehicles from the server, plus the mutations. Conflicts reach the caller as an `ApiError`. */
export default function useVehicles() {
  const queryClient = useQueryClient();
  const enabled = useStaffEnabled();
  const query = useQuery({
    queryKey: FLEET_KEYS.vehicles,
    queryFn: vehiclesApi.listVehicles,
    enabled,
  });
  // A vehicle change moves the drivers' permanent-vehicle link, and deleting removes its off-days.
  const refresh = () =>
    Promise.all(
      [FLEET_KEYS.vehicles, FLEET_KEYS.drivers, FLEET_KEYS.offDays, FLEET_KEYS.schedules].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    );

  const create = useMutation({ mutationFn: vehiclesApi.createVehicle, onSuccess: refresh });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<vehiclesApi.VehicleInput> }) =>
      vehiclesApi.updateVehicle(id, patch),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: vehiclesApi.deleteVehicle, onSuccess: refresh });

  return {
    vehicles: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    addVehicle: create.mutateAsync,
    updateVehicle: (id: string, patch: Partial<vehiclesApi.VehicleInput>) =>
      update.mutateAsync({ id, patch }),
    deleteVehicle: remove.mutateAsync,
  };
}
