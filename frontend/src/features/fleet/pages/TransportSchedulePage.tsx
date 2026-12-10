import { CalendarOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import OffDayForm from "@/features/fleet/components/OffDayForm";
import TransportScheduleForm from "@/features/fleet/components/TransportScheduleForm";
import useOffDays from "@/features/fleet/hooks/useOffDays";
import useTransportSchedule from "@/features/fleet/hooks/useTransportSchedule";
import useVehicles from "@/features/fleet/hooks/useVehicles";
import {
  formatScheduledDays,
  formatTimeDisplay,
  getScheduledDays,
} from "@/features/fleet/utils/scheduleUtils";
import { errorMessage } from "@/shared/api/client";
import Button from "@/shared/ui/Button";
import DataTable from "@/shared/ui/DataTable";
import ErrorBanner from "@/shared/ui/ErrorBanner";
import Modal from "@/shared/ui/Modal";
import PageTitle from "@/shared/ui/PageTitle";
import Tabs from "@/shared/ui/Tabs";
import useConfirm from "@/shared/ui/useConfirm";
import { formatDate } from "@/shared/utils/date";
import type { StudentTransportSchedule, StudentTransportVehicle } from "@/types";

type Tab = "schedule" | "offdays";

export default function TransportSchedulePage() {
  const { vehicles } = useVehicles();
  const {
    schedules,
    isLoading: schedulesLoading,
    error: schedulesError,
    saveSchedule,
    deleteSchedule,
  } = useTransportSchedule();
  const {
    offDays,
    isLoading: offDaysLoading,
    error: offDaysError,
    addOffDay,
    deleteOffDay,
  } = useOffDays();
  const { confirm, confirmDialog } = useConfirm();

  const [tab, setTab] = useState<Tab>("schedule");
  const [actionError, setActionError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  const [isAddRouteOpen, setIsAddRouteOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<StudentTransportVehicle | null>(null);
  const [isAddOffDayOpen, setIsAddOffDayOpen] = useState(false);

  function getVehicle(vehicleId: string) {
    return vehicles.find((item) => item.id === vehicleId);
  }

  function getVehicleLabel(vehicleId: string) {
    const vehicle = getVehicle(vehicleId);

    return vehicle ? `${vehicle.registrationNumber} (${vehicle.category})` : "Unknown Vehicle";
  }

  async function handleRouteSubmit(vehicleId: string, schedule: StudentTransportSchedule) {
    await saveSchedule(vehicleId, schedule);
    setEditingRoute(null);
    setIsAddRouteOpen(false);
  }

  function formatFreeAfterSummary(schedule: StudentTransportSchedule) {
    const days = getScheduledDays(schedule);
    const first = days[0];
    if (!first) return "—";

    const firstTime = schedule[first];
    const allSame = days.every((day) => schedule[day] === firstTime);

    if (allSame && firstTime) {
      return formatTimeDisplay(firstTime);
    }

    return days.map((day) => (
      <div key={day} className="text-xs leading-5">
        <span className="font-medium text-text">{day}:</span>{" "}
        <span className="text-secondary">{formatTimeDisplay(schedule[day] ?? "")}</span>
      </div>
    ));
  }

  async function handleDeleteRoute(entry: StudentTransportVehicle) {
    const confirmed = await confirm({
      title: "Remove from schedule",
      message: `Remove ${getVehicleLabel(entry.vehicleId)} from the student transport schedule?`,
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (confirmed) await run(() => deleteSchedule(entry.vehicleId));
  }

  async function handleDeleteOffDay(offDayId: string) {
    const confirmed = await confirm({
      title: "Remove off-day",
      message: "Remove this off-day entry?",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (confirmed) await run(() => deleteOffDay(offDayId));
  }

  return (
    <div className="space-y-6">
      <PageTitle
        title="Transport Schedule"
        subtitle="Vehicles used for regular student transportation, and when each becomes free for requisition"
        actions={
          tab === "schedule" ? (
            <Button icon={Plus} onClick={() => setIsAddRouteOpen(true)}>
              Add Vehicle
            </Button>
          ) : (
            <Button icon={CalendarOff} onClick={() => setIsAddOffDayOpen(true)}>
              Mark Off-Day
            </Button>
          )
        }
      />

      <ErrorBanner>{actionError}</ErrorBanner>

      <Tabs
        label="Transport schedule sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "schedule", label: `Student Transport Vehicles (${schedules.length})` },
          { value: "offdays", label: `Vehicle Off-Days (${offDays.length})` },
        ]}
      />

      {tab === "schedule" ? (
        <DataTable
          striped
          isLoading={schedulesLoading}
          error={schedulesError}
          rows={schedules}
          rowKey={(entry) => entry.id}
          emptyTitle="No student transport vehicles found"
          emptyDescription="Add a vehicle used for regular student transportation."
          columns={[
            {
              header: "Vehicle Number",
              className: "font-medium",
              render: (entry) =>
                getVehicle(entry.vehicleId)?.registrationNumber ?? "Unknown Vehicle",
            },
            {
              header: "Vehicle Category",
              className: "text-text-muted",
              render: (entry) => getVehicle(entry.vehicleId)?.category ?? "—",
            },
            {
              header: "Scheduled Days",
              className: "font-medium text-secondary",
              render: (entry) => formatScheduledDays(entry.schedule),
            },
            { header: "Free After", render: (entry) => formatFreeAfterSummary(entry.schedule) },
            {
              header: "Actions",
              align: "right",
              render: (entry) => (
                <div className="flex justify-end gap-3">
                  <Button icon={Pencil} variant="link" onClick={() => setEditingRoute(entry)}>
                    Edit
                  </Button>
                  <Button
                    icon={Trash2}
                    variant="linkDanger"
                    onClick={() => void handleDeleteRoute(entry)}
                  >
                    Delete
                  </Button>
                </div>
              ),
            },
          ]}
        />
      ) : (
        <DataTable
          striped
          isLoading={offDaysLoading}
          error={offDaysError}
          rows={offDays}
          rowKey={(offDay) => offDay.id}
          emptyTitle="No off-days found"
          emptyDescription="Mark a vehicle unavailable for a date or weekday."
          columns={[
            {
              header: "Vehicle",
              className: "font-medium",
              render: (offDay) => getVehicleLabel(offDay.vehicleId),
            },
            { header: "Type", className: "text-text-muted", render: (offDay) => offDay.type },
            {
              header: "Date / Weekday",
              className: "text-text-muted",
              render: (offDay) =>
                offDay.type === "One-time" ? formatDate(offDay.date) : (offDay.weekday ?? "—"),
            },
            {
              header: "Reason",
              className: "text-text-muted",
              render: (offDay) => offDay.reason ?? "—",
            },
            {
              header: "Actions",
              align: "right",
              render: (offDay) => (
                <Button
                  icon={Trash2}
                  variant="linkDanger"
                  onClick={() => void handleDeleteOffDay(offDay.id)}
                >
                  Delete
                </Button>
              ),
            },
          ]}
        />
      )}

      {isAddRouteOpen ? (
        <Modal title="Add Student Transport Vehicle" onClose={() => setIsAddRouteOpen(false)}>
          <TransportScheduleForm
            onSubmit={handleRouteSubmit}
            onCancel={() => setIsAddRouteOpen(false)}
          />
        </Modal>
      ) : null}

      {editingRoute ? (
        <Modal title="Edit Student Transport Schedule" onClose={() => setEditingRoute(null)}>
          <TransportScheduleForm
            key={editingRoute.id}
            route={editingRoute}
            onSubmit={handleRouteSubmit}
            onCancel={() => setEditingRoute(null)}
          />
        </Modal>
      ) : null}

      {isAddOffDayOpen ? (
        <Modal title="Mark Off-Day" onClose={() => setIsAddOffDayOpen(false)}>
          <OffDayForm
            onSubmit={async (offDay) => {
              await addOffDay(offDay);
              setIsAddOffDayOpen(false);
            }}
            onCancel={() => setIsAddOffDayOpen(false)}
          />
        </Modal>
      ) : null}

      {confirmDialog}
    </div>
  );
}
