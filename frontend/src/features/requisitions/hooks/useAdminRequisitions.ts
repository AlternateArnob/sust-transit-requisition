import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import * as adminApi from "@/shared/api/adminRequisitions";
import * as mileageApi from "@/shared/api/mileage";
import * as tripsApi from "@/shared/api/trips";
import useStaffEnabled from "@/shared/api/useStaffEnabled";
import type { RejectionReason } from "@/types";

const KEYS = {
  list: ["admin-requisitions"] as const,
  one: (id: string) => ["admin-requisition", id] as const,
  options: (tripId: string) => ["vehicle-options", tripId] as const,
};

/** One page of the Transport Office list. The server scopes the queue to the signed-in role. */
export function useAdminRequisitions(query: adminApi.AdminRequisitionQuery) {
  const enabled = useStaffEnabled();
  const result = useQuery({
    queryKey: [...KEYS.list, query],
    queryFn: () => adminApi.listAdminRequisitions(query),
    enabled,
    placeholderData: keepPreviousData,
  });
  return {
    requisitions: result.data?.data ?? [],
    meta: result.data?.meta,
    isLoading: result.isLoading,
    error: result.error,
  };
}

/** The requisition open in the detail window. Kept apart from the list so it stays open when an action moves it out of the current tab. */
export function useAdminRequisition(id: string | null) {
  const enabled = useStaffEnabled() && id !== null;
  const result = useQuery({
    queryKey: KEYS.one(id ?? ""),
    queryFn: () => adminApi.getAdminRequisition(id!),
    enabled,
  });
  return { requisition: result.data, isLoading: result.isLoading, error: result.error };
}

/** Every vehicle with its eligibility for one trip (blockers and warnings come from the server). */
export function useVehicleOptions(tripId: string) {
  const result = useQuery({
    queryKey: KEYS.options(tripId),
    queryFn: () => tripsApi.listVehicleOptions(tripId),
    staleTime: 0,
    gcTime: 0,
  });
  return { options: result.data ?? [], isLoading: result.isLoading, error: result.error };
}

/**
 * The In-Charge's and the Administrator's actions. Each one rejects with the server's `ApiError`
 * (a `409` with its own message for a state or eligibility refusal), which the caller shows as it is.
 */
export function useAdminRequisitionActions() {
  const queryClient = useQueryClient();
  // An action changes the requisition, the lists it appears in, and which vehicles are free.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: KEYS.list }),
      queryClient.invalidateQueries({ queryKey: ["admin-requisition"] }),
      queryClient.invalidateQueries({ queryKey: ["vehicle-options"] }),
      // Completing a trip or recording mileage changes what the slips list and the applicant sees.
      queryClient.invalidateQueries({ queryKey: ["duty-slips"] }),
      queryClient.invalidateQueries({ queryKey: ["my-mileage"] }),
      // A completed trip joins the Mileage page's awaiting list at once.
      queryClient.invalidateQueries({ queryKey: ["staff-mileage"] }),
    ]);

  const assign = useMutation({
    mutationFn: ({ tripId, vehicleId }: { tripId: string; vehicleId: string }) =>
      tripsApi.assignVehicle(tripId, vehicleId),
    onSuccess: refresh,
    // A refusal usually means the vehicle's situation changed since the list was loaded (it was
    // taken, or put out of use). Read the list again so the card shows the blockers, not "Select".
    onError: () => queryClient.invalidateQueries({ queryKey: ["vehicle-options"] }),
  });
  const removeAllocation = useMutation({
    mutationFn: tripsApi.removeAllocation,
    onSuccess: refresh,
  });
  const forward = useMutation({
    mutationFn: adminApi.forwardToAdministrator,
    onSuccess: refresh,
  });
  const sendBackToApplicant = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      adminApi.sendBackToApplicant(id, note),
    onSuccess: refresh,
  });
  const sendBackToInCharge = useMutation({
    mutationFn: ({ id, remarks }: { id: string; remarks: string }) =>
      adminApi.sendBackToInCharge(id, remarks),
    onSuccess: refresh,
  });
  const approveTrip = useMutation({ mutationFn: tripsApi.approveTrip, onSuccess: refresh });
  const rejectTrip = useMutation({
    mutationFn: ({
      tripId,
      reason,
      remarks,
    }: {
      tripId: string;
      reason: RejectionReason;
      remarks?: string | undefined;
    }) => tripsApi.rejectTrip(tripId, reason, remarks),
    onSuccess: refresh,
  });
  const resetTripDecision = useMutation({
    mutationFn: tripsApi.resetTripDecision,
    onSuccess: refresh,
  });

  const completeTrip = useMutation({ mutationFn: mileageApi.completeTrip, onSuccess: refresh });
  const recordMileage = useMutation({
    mutationFn: ({ tripId, distanceKm }: { tripId: string; distanceKm: number }) =>
      mileageApi.recordMileage(tripId, distanceKm),
    onSuccess: refresh,
  });

  return {
    assignVehicle: (tripId: string, vehicleId: string) => assign.mutateAsync({ tripId, vehicleId }),
    removeAllocation: removeAllocation.mutateAsync,
    forward: forward.mutateAsync,
    sendBackToApplicant: (id: string, note: string) =>
      sendBackToApplicant.mutateAsync({ id, note }),
    sendBackToInCharge: (id: string, remarks: string) =>
      sendBackToInCharge.mutateAsync({ id, remarks }),
    approveTrip: approveTrip.mutateAsync,
    rejectTrip: (tripId: string, reason: RejectionReason, remarks?: string) =>
      rejectTrip.mutateAsync({ tripId, reason, remarks }),
    resetTripDecision: resetTripDecision.mutateAsync,
    completeTrip: completeTrip.mutateAsync,
    recordMileage: (tripId: string, distanceKm: number) =>
      recordMileage.mutateAsync({ tripId, distanceKm }),
  };
}
