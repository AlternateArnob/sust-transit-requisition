import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import * as scheduleApi from "@/shared/api/transportSchedule";
import useStaffEnabled from "@/shared/api/useStaffEnabled";
import type { StudentTransportSchedule } from "@/types";

import { FLEET_KEYS } from "./useDrivers";

/** The student-transport schedule of every vehicle. Saving replaces a vehicle's whole schedule. */
export default function useTransportSchedule() {
  const queryClient = useQueryClient();
  const enabled = useStaffEnabled();
  const query = useQuery({
    queryKey: FLEET_KEYS.schedules,
    queryFn: scheduleApi.listTransportSchedules,
    enabled,
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: FLEET_KEYS.schedules }),
      queryClient.invalidateQueries({ queryKey: FLEET_KEYS.lookup }),
    ]);

  const save = useMutation({
    mutationFn: ({
      vehicleId,
      schedule,
    }: {
      vehicleId: string;
      schedule: StudentTransportSchedule;
    }) => scheduleApi.saveTransportSchedule(vehicleId, schedule),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: scheduleApi.deleteTransportSchedule,
    onSuccess: refresh,
  });

  return {
    schedules: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    saveSchedule: (vehicleId: string, schedule: StudentTransportSchedule) =>
      save.mutateAsync({ vehicleId, schedule }),
    /** By vehicle id: a vehicle has at most one schedule. */
    deleteSchedule: remove.mutateAsync,
  };
}
