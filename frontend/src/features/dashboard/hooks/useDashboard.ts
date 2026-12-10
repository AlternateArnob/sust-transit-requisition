import { useQuery } from "@tanstack/react-query";

import useAuth from "@/features/auth/hooks/useAuth";
import * as api from "@/shared/api/dashboard";
import useStaffEnabled from "@/shared/api/useStaffEnabled";
import { isApplicantSide } from "@/shared/utils/permissions";

/** Transport In-Charge, Administrator and Super Admin: fleet, queue and today's allocations. */
export function useOperationsDashboard() {
  const enabled = useStaffEnabled();
  const result = useQuery({
    queryKey: ["dashboard", "operations"],
    queryFn: api.getOperationsDashboard,
    enabled,
    // Counts change with every action elsewhere; read them again each time the page opens.
    staleTime: 0,
  });
  return { dashboard: result.data, isLoading: result.isLoading, error: result.error };
}

/** Applicant and Department Head: the signed-in user's own requisitions. */
export function useApplicantDashboard() {
  const { currentUser } = useAuth();
  const enabled = Boolean(
    currentUser && !currentUser.nextStep && isApplicantSide(currentUser.role),
  );
  const result = useQuery({
    queryKey: ["dashboard", "applicant"],
    queryFn: api.getApplicantDashboard,
    enabled,
    // Counts change with every action elsewhere; read them again each time the page opens.
    staleTime: 0,
  });
  return { dashboard: result.data, isLoading: result.isLoading, error: result.error };
}
