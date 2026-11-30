import useAuth from "@/features/auth/hooks/useAuth";

const FLEET_ROLES = ["TransportInCharge", "TransportAdministrator", "SuperAdmin"];

/**
 * True when the signed-in user may read the fleet endpoints (Transport Office and Super Admin) and
 * has finished onboarding. Other roles get empty lists instead of 403 requests.
 */
export default function useStaffEnabled(): boolean {
  const { currentUser } = useAuth();
  return Boolean(currentUser && !currentUser.nextStep && FLEET_ROLES.includes(currentUser.role));
}
