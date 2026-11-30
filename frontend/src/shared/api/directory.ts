import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "./client";

// `/directory/*` (Part 1 §12.2): the department and office names. Public; the server checks every
// profile against these exact names, so the lists are never kept in the client.

const getNames = async (path: string): Promise<string[]> =>
  (await apiRequest<{ data: string[] }>(path, { auth: false })).data;

export const getDepartments = () => getNames("/directory/departments");
export const getOffices = () => getNames("/directory/offices");

const DAY_MS = 24 * 60 * 60 * 1000;

/** Department and office names for the select boxes (cached for the session). */
export function useDirectory() {
  const departments = useQuery({
    queryKey: ["directory", "departments"],
    queryFn: getDepartments,
    staleTime: DAY_MS,
  });
  const offices = useQuery({
    queryKey: ["directory", "offices"],
    queryFn: getOffices,
    staleTime: DAY_MS,
  });
  return {
    departments: departments.data ?? [],
    offices: offices.data ?? [],
    isLoading: departments.isLoading || offices.isLoading,
    isError: departments.isError || offices.isError,
  };
}
