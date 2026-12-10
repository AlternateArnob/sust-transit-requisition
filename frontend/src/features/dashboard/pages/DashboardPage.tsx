import useAuth from "@/features/auth/hooks/useAuth";
import SuperAdminDashboard from "@/features/dashboard/components/SuperAdminDashboard";
import TransportAdministratorDashboard from "@/features/dashboard/components/TransportAdministratorDashboard";
import TransportInChargeDashboard from "@/features/dashboard/components/TransportInChargeDashboard";
import { ApplicantDashboardContent } from "@/features/dashboard/pages/ApplicantDashboardPage";
import {
  isDepartmentHead,
  isSuperAdmin,
  isTransportAdministrator,
} from "@/shared/utils/permissions";

/**
 * One landing page under /admin, by role. The Transport Office roles read `/dashboard/operations`,
 * a Department Head reads `/dashboard/applicant` (their own requisitions, as an Applicant does).
 */
export default function DashboardPage() {
  const { currentUser } = useAuth();

  // A Department Head also applies for vehicles; their dashboard shows their own requisitions.
  if (isDepartmentHead(currentUser?.role)) {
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
