import { apiRequest } from "./client";
import type { ApiRole, ApiUser } from "./types";

// `/users` (Part 1 §12.4): account management, Super Admin only.

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface UserListParams {
  page?: number;
  pageSize?: number;
  q?: string;
  role?: ApiRole;
  isActive?: boolean;
  sort?: string;
}

export interface UserPage {
  data: ApiUser[];
  meta: PageMeta;
}

export type AppointableRole = "TransportInCharge" | "TransportAdministrator" | "SuperAdmin";

export interface CreateUserInput {
  fullName: string;
  email: string;
  role: AppointableRole;
  password: string;
}

/** Only what changes is sent. An empty `mobile`, or a `null` scope, clears the value. */
export interface UpdateUserInput {
  fullName?: string;
  email?: string;
  mobile?: string | null;
  role?: ApiRole;
  isActive?: boolean;
  headOfDepartment?: string | null;
  headOfOffice?: string | null;
}

export const listUsers = (params: UserListParams = {}): Promise<UserPage> =>
  apiRequest<UserPage>("/users", {
    query: { ...params, ...(params.q ? {} : { q: undefined }) },
  });

export const createUser = (input: CreateUserInput): Promise<ApiUser> =>
  apiRequest<ApiUser>("/users", { method: "POST", body: input });

export const updateUser = (id: string, patch: UpdateUserInput): Promise<ApiUser> =>
  apiRequest<ApiUser>(`/users/${id}`, { method: "PATCH", body: patch });

export const deleteUser = (id: string): Promise<void> =>
  apiRequest<void>(`/users/${id}`, { method: "DELETE" });
