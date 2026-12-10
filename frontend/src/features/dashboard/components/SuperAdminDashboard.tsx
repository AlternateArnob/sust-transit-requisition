import { ShieldCheck, UserCog, Users, UserX } from "lucide-react";

import { PATHS } from "@/app/paths";
import { useOperationsDashboard } from "@/features/dashboard/hooks/useDashboard";
import StatCard from "@/shared/ui/StatCard";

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
          icon={Users}
          label="Total Transport Office Accounts"
          value={accounts?.total ?? 0}
          href={PATHS.users}
        />
        <StatCard
          icon={UserCog}
          label="Transport In-Charge"
          value={byRole("TransportInCharge")}
          href={PATHS.users}
        />
        <StatCard
          icon={UserCog}
          label="Transport Administrator"
          value={byRole("TransportAdministrator")}
          href={PATHS.users}
        />
        <StatCard
          icon={ShieldCheck}
          label="Super Admin"
          value={byRole("SuperAdmin")}
          href={PATHS.users}
        />
        <StatCard
          icon={UserX}
          label="Deactivated Accounts"
          value={deactivatedCount}
          href={PATHS.users}
          accent={deactivatedCount > 0 ? "warning" : "default"}
        />
      </div>
    </div>
  );
}
