import { useEffect, useState } from "react";
import type { Requisition, ApplicationStatus } from "@/types";
import { STORAGE_KEYS } from "@/shared/config/storageKeys";

const STORAGE_KEY = STORAGE_KEYS.requisitions;

export default function useRequisitions() {
  const [requisitions, setRequisitions] = useState<Requisition[]>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);

    if (!stored) {
      return [];
    }

    try {
      return JSON.parse(stored);
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(requisitions));
  }, [requisitions]);

  function markReadyForAccounts(requisitionId: string) {
    setRequisitions((current) =>
      current.map((requisition) =>
        requisition.id === requisitionId
          ? { ...requisition, status: "Ready for Accounts" as const }
          : requisition,
      ),
    );
  }

  /**
   * (FRD §22) Transport Office marks an approved trip
   * Completed once it's actually happened. Deliberately independent of
   * mileage (§22: "completion status and mileage shall be stored
   * separately") — this only ever transitions Approved → Completed, and
   * doesn't touch or require a MileageEntry.
   *
   * Once every trip on the requisition is settled (Completed or
   * Rejected — nothing left Approved/Pending), the requisition itself
   * becomes "Completed" too, unless it's already reached the more
   * specific "Ready for Accounts" state via the mileage flow, which
   * this must not regress.
   */
  function completeTrip(requisitionId: string, tripId: string) {
    setRequisitions((current) =>
      current.map((requisition) => {
        if (requisition.id !== requisitionId) {
          return requisition;
        }

        const trips = requisition.trips.map((trip) =>
          trip.id === tripId && trip.status === "Approved"
            ? { ...trip, status: "Completed" as const }
            : trip,
        );

        const stillOutstanding = trips.some(
          (trip) => trip.status === "Approved" || trip.status === "Pending",
        );

        const status: ApplicationStatus =
          !stillOutstanding && requisition.status !== "Ready for Accounts"
            ? "Completed"
            : requisition.status;

        return { ...requisition, trips, status };
      }),
    );
  }

  return {
    requisitions,
    markReadyForAccounts,
    completeTrip,
  };
}
