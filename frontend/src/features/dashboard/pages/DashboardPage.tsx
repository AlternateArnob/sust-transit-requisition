import useAuth from "@/features/auth/hooks/useAuth";
import { isTransportAdministrator, isSuperAdmin } from "@/shared/utils/permissions";

import { ApplicantDashboardContent } from "@/features/dashboard/pages/ApplicantDashboardPage";
import SuperAdminDashboard from "@/features/dashboard/components/SuperAdminDashboard";
import TransportAdministratorDashboard from "@/features/dashboard/components/TransportAdministratorDashboard";
import TransportInChargeDashboard from "@/features/dashboard/components/TransportInChargeDashboard";

/**
 * One landing page under /admin, by role. The Transport Office roles read `/dashboard/operations`,
 * a Department Head reads `/dashboard/applicant` (their own requisitions, as an Applicant does).
 */
export default function DashboardPage() {
  const { currentUser } = useAuth();

  // A Department Head also applies for vehicles; their dashboard shows their own requisitions.
  if (currentUser?.role === "DepartmentHead") {
    return <ApplicantDashboardContent />;
  }

  if (isSuperAdmin(currentUser?.role)) {
    return <SuperAdminDashboard />;
  }

  if (isTransportAdministrator(currentUser?.role)) {
    return <TransportAdministratorDashboard />;
  }

  return <TransportInChargeDashboard />;
}
