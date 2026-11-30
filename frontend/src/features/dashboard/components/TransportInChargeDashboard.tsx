import StatCard from "@/shared/ui/StatCard";
import { useOperationsDashboard } from "@/features/dashboard/hooks/useDashboard";
import DashboardHeader from "./DashboardHeader";
import TodaysAllocationsPanel from "./TodaysAllocationsPanel";

export default function TransportInChargeDashboard() {
  const { dashboard } = useOperationsDashboard();
  const stats = dashboard ?? {
    totalVehicles: 0,
    activeVehicles: 0,
    underMaintenance: 0,
    activeDrivers: 0,
    todaysAllocations: [],
    pendingRequisitions: 0,
    unreadNotifications: 0,
  };

  return (
    <div className="space-y-6">
      <DashboardHeader subtitle="Transport administration overview" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Vehicle" value={stats.totalVehicles} href="/admin/vehicle" />
        <StatCard
          label="Active Vehicles"
          value={stats.activeVehicles}
          href="/admin/vehicle"
          accent="success"
        />
        <StatCard
          label="Under Maintenance"
          value={stats.underMaintenance}
          href="/admin/vehicle"
          accent="warning"
        />
        <StatCard
          label="Today's Allocations"
          value={stats.todaysAllocations.length}
          href="/admin/requisitions"
        />
        <StatCard
          label="Pending Requisitions"
          value={stats.pendingRequisitions}
          href="/admin/requisitions"
          accent="warning"
        />
        <StatCard
          label="Unread Notifications"
          value={stats.unreadNotifications}
          href="/admin/notifications"
        />
        <StatCard label="Active Drivers" value={stats.activeDrivers} href="/admin/driver" />
      </div>

      <div className="grid grid-cols-1 gap-6">
        <TodaysAllocationsPanel allocations={stats.todaysAllocations} />
      </div>
    </div>
  );
}
