import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { listAwaitingMileage, listRecordedMileage, recordMileage } from "@/shared/api/mileage";

export const PAGE_SIZE = 20;

/** Trips waiting for a distance (`GET /mileage/awaiting`) and saving one (`POST /trips/:id/mileage`). */
export function useAwaitingMileage(page: number) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["staff-mileage", "awaiting", page],
    queryFn: () => listAwaitingMileage({ page, pageSize: PAGE_SIZE }),
  });
  const save = useMutation({
    mutationFn: ({ tripId, distanceKm }: { tripId: string; distanceKm: number }) =>
      recordMileage(tripId, distanceKm),
    // Saving moves the trip to Recorded and may complete the requisition.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["staff-mileage"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-requisition"] }),
        queryClient.invalidateQueries({ queryKey: ["my-mileage"] }),
      ]),
  });
  return {
    trips: query.data?.data ?? [],
    total: query.data?.meta.total ?? 0,
    isLoading: query.isLoading,
    error: query.error,
    save: (tripId: string, distanceKm: number) => save.mutateAsync({ tripId, distanceKm }),
  };
}

/** Distances already recorded (`GET /mileage`), newest first. */
export function useRecordedMileage(page: number) {
  const query = useQuery({
    queryKey: ["staff-mileage", "recorded", page],
    queryFn: () => listRecordedMileage({ page, pageSize: PAGE_SIZE }),
  });
  return {
    entries: query.data?.data ?? [],
    total: query.data?.meta.total ?? 0,
    isLoading: query.isLoading,
    error: query.error,
  };
}
