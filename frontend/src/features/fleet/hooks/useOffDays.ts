import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import * as offDaysApi from "@/shared/api/offDays";
import useStaffEnabled from "@/shared/api/useStaffEnabled";

import { FLEET_KEYS } from "./useDrivers";

/** Vehicle off-days from the server. An off-day that clashes with an allocation is refused (409). */
export default function useOffDays() {
  const queryClient = useQueryClient();
  const enabled = useStaffEnabled();
  const query = useQuery({
    queryKey: FLEET_KEYS.offDays,
    queryFn: offDaysApi.listOffDays,
    enabled,
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: FLEET_KEYS.offDays }),
      queryClient.invalidateQueries({ queryKey: FLEET_KEYS.lookup }),
    ]);

  const create = useMutation({ mutationFn: offDaysApi.createOffDay, onSuccess: refresh });
  const remove = useMutation({ mutationFn: offDaysApi.deleteOffDay, onSuccess: refresh });

  return {
    offDays: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    addOffDay: create.mutateAsync,
    deleteOffDay: remove.mutateAsync,
  };
}
