import StatCard from "@/shared/ui/StatCard";
import { useOperationsDashboard } from "@/features/dashboard/hooks/useDashboard";
import DashboardHeader from "./DashboardHeader";
import TodaysAllocationsPanel from "./TodaysAllocationsPanel";

export default function TransportAdministratorDashboard() {
  const { dashboard } = useOperationsDashboard();
  const allocations = dashboard?.todaysAllocations ?? [];

  return (
    <div className="space-y-6">
      <DashboardHeader subtitle="Requisition queue overview" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Today's Allocations"
          value={allocations.length}
          href="/admin/requisitions"
        />
        <StatCard
          label="Pending Requisitions"
          value={dashboard?.pendingRequisitions ?? 0}
          href="/admin/requisitions"
          accent="warning"
        />
        <StatCard
          label="Unread Notifications"
          value={dashboard?.unreadNotifications ?? 0}
          href="/admin/notifications"
        />
      </div>

      <div className="grid grid-cols-1 gap-6">
        <TodaysAllocationsPanel allocations={allocations} />
      </div>
    </div>
  );
}
