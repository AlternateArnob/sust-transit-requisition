import { useQuery } from "@tanstack/react-query";

import useAuth from "@/features/auth/hooks/useAuth";
import { listMyMileage } from "@/shared/api/mileage";
import { isApplicantSide } from "@/shared/utils/permissions";

/** My mileage-eligible requisitions with the distances recorded so far (`GET /mileage/mine`). */
export default function useMyMileage() {
  const { currentUser } = useAuth();
  // Only Applicant and Department Head have this endpoint; others would get a 403.
  const enabled = Boolean(
    currentUser && !currentUser.nextStep && isApplicantSide(currentUser.role),
  );
  const result = useQuery({ queryKey: ["my-mileage"], queryFn: listMyMileage, enabled });
  return { requisitions: result.data ?? [], isLoading: result.isLoading, error: result.error };
}
