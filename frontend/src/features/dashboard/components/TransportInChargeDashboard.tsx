import { Bell, Bus, CalendarCheck, Hourglass, IdCard, Wrench } from "lucide-react";

import { PATHS } from "@/app/paths";
import { useOperationsDashboard } from "@/features/dashboard/hooks/useDashboard";
import StatCard from "@/shared/ui/StatCard";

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
        <StatCard
          icon={Bus}
          label="Total Vehicle"
          value={stats.totalVehicles}
          href={PATHS.vehicles}
        />
        <StatCard
          icon={Bus}
          label="Active Vehicles"
          value={stats.activeVehicles}
          href={PATHS.vehicles}
          accent="success"
        />
        <StatCard
          icon={Wrench}
          label="Under Maintenance"
          value={stats.underMaintenance}
          href={PATHS.vehicles}
          accent="warning"
        />
        <StatCard
          icon={CalendarCheck}
          label="Today's Allocations"
          value={stats.todaysAllocations.length}
          href={PATHS.requisitions}
        />
        <StatCard
          icon={Hourglass}
          label="Pending Requisitions"
          value={stats.pendingRequisitions}
          href={PATHS.requisitions}
          accent="warning"
        />
        <StatCard
          icon={Bell}
          label="Unread Notifications"
          value={stats.unreadNotifications}
          href={PATHS.adminNotifications}
        />
        <StatCard
          icon={IdCard}
          label="Active Drivers"
          value={stats.activeDrivers}
          href={PATHS.drivers}
        />
      </div>

      <div className="grid grid-cols-1 gap-6">
        <TodaysAllocationsPanel allocations={stats.todaysAllocations} />
      </div>
    </div>
  );
}
