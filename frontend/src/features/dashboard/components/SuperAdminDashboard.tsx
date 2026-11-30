import StatCard from "@/shared/ui/StatCard";
import { useOperationsDashboard } from "@/features/dashboard/hooks/useDashboard";
import DashboardHeader from "./DashboardHeader";

export default function SuperAdminDashboard() {
  const { dashboard } = useOperationsDashboard();
  const accounts = dashboard?.accounts;
  const byRole = (role: string) => accounts?.byRole[role] ?? 0;
  const deactivatedCount = accounts?.deactivated ?? 0;

  return (
    <div className="space-y-6">
      <DashboardHeader subtitle="Transport Office account overview" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Transport Office Accounts"
          value={accounts?.total ?? 0}
          href="/admin/users"
        />
        <StatCard
          label="Transport In-Charge"
          value={byRole("TransportInCharge")}
          href="/admin/users"
        />
        <StatCard
          label="Transport Administrator"
          value={byRole("TransportAdministrator")}
          href="/admin/users"
        />
        <StatCard label="Super Admin" value={byRole("SuperAdmin")} href="/admin/users" />
        <StatCard
          label="Deactivated Accounts"
          value={deactivatedCount}
          href="/admin/users"
          accent={deactivatedCount > 0 ? "warning" : "default"}
        />
      </div>
    </div>
  );
}
