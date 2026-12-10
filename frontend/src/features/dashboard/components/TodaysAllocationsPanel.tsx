import { Link } from "react-router-dom";

import { PATHS } from "@/app/paths";
import type { TodaysAllocation } from "@/shared/api/dashboard";

/** The first five of today's allocations, as the server describes them (vehicle and driver included). */
export default function TodaysAllocationsPanel({
  allocations,
}: {
  allocations: TodaysAllocation[];
}) {
  return (
    <div className="rounded-lg border border-border bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <p className="text-sm font-medium text-text">Today's Allocations</p>

        <Link
          to={PATHS.requisitions}
          className="text-xs font-medium text-secondary hover:underline"
        >
          View all
        </Link>
      </div>

      <div className="divide-y divide-border">
        {allocations.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-text-muted">
            No allocations scheduled for today.
          </p>
        ) : (
          allocations.slice(0, 5).map((allocation) => (
            <div key={allocation.id} className="px-5 py-3">
              <p className="text-sm font-medium text-text">
                {allocation.startTime}–{allocation.endTime} ·{" "}
                {allocation.vehicleRegistrationNumber
                  ? `${allocation.vehicleRegistrationNumber} (${allocation.vehicleCategory ?? "—"})`
                  : "Unknown Vehicle"}
              </p>

              <p className="mt-0.5 text-xs text-text-muted">
                Driver: {allocation.driverName ?? "No driver"}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
