import { useQuery } from "@tanstack/react-query";

import { lookupSchedule } from "@/shared/api/transportSchedule";
import useStaffEnabled from "@/shared/api/useStaffEnabled";

import { FLEET_KEYS } from "./useDrivers";

/** Every vehicle's off-day, student-transport and allocation status on one date (`YYYY-MM-DD`). */
export default function useScheduleLookup(date: string) {
  const enabled = useStaffEnabled();
  return useQuery({
    queryKey: [...FLEET_KEYS.lookup, date],
    queryFn: () => lookupSchedule(date),
    enabled: enabled && date !== "",
  });
}
