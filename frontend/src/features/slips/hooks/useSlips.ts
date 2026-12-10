import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  downloadConfirmationSlip,
  downloadDriverSlip,
  generateAndDownloadDutySlip,
} from "@/features/slips/utils/pdf/downloadSlips";
import { listDutySlips } from "@/shared/api/slips";
import useStaffEnabled from "@/shared/api/useStaffEnabled";

const DUTY_SLIPS_KEY = ["duty-slips"] as const;

/** Per driver: the trips a duty slip could list now, and the slips already generated. Staff only. */
export function useDutySlipGroups(requisitionId: string, enabled: boolean) {
  const staff = useStaffEnabled();
  const result = useQuery({
    queryKey: [...DUTY_SLIPS_KEY, requisitionId],
    queryFn: () => listDutySlips(requisitionId),
    enabled: enabled && staff,
  });
  return { groups: result.data ?? [], isLoading: result.isLoading, error: result.error };
}

/**
 * The slip downloads. Each one rejects with the server's `ApiError`, which the caller shows as it
 * is. Generating a duty slip changes the history, so the list is read again afterwards.
 */
export function useSlipActions() {
  const queryClient = useQueryClient();
  return {
    downloadConfirmationSlip,
    downloadDriverSlip,
    generateDutySlip: async (requisitionId: string, driverId: string) => {
      try {
        await generateAndDownloadDutySlip(requisitionId, driverId);
      } finally {
        // Also on a failure after the server recorded the slip (e.g. the PDF could not be saved).
        await queryClient.invalidateQueries({ queryKey: DUTY_SLIPS_KEY });
      }
    },
  };
}
