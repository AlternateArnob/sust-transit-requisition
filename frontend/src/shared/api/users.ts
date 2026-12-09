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

/**
 * Only what changes is sent. An empty `mobile` clears the value. A name that comes from the
 * university records cannot be sent at all. `DepartmentHead` is not a role to set: it follows the
 * approval authorities (Authorities page), and an account is switched on or off with
 * `activateUser` / `deactivateUser`, which show what the change affects first.
 */
export interface UpdateUserInput {
  fullName?: string;
  email?: string;
  mobile?: string | null;
  role?: Exclude<ApiRole, "DepartmentHead">;
}

/** What deactivating an account would end (and, with `confirm`, did end). */
export interface AccountAccessReport {
  /** `false` when the call only reported what deactivating would do. */
  deactivated: boolean;
  user: ApiUser;
  /** The approval authorities that end with the account. */
  authorities: {
    id: string;
    type: "DepartmentHead" | "OfficeHead";
    unit: { id: number; name: string };
  }[];
  /** Requisitions waiting for a recommendation in the units those authorities cover. */
  waitingRequisitions: { total: number; sample: { id: string; department?: string }[] };
}

/**
 * `deleted`: nothing referred to the account, so it is gone. `erased`: it has history, so its
 * login and personal details are gone and the row stays as "Deleted user".
 */
export interface DeleteUserResult {
  outcome: "deleted" | "erased";
}

export const listUsers = (params: UserListParams = {}): Promise<UserPage> =>
  apiRequest<UserPage>("/users", {
    query: { ...params, ...(params.q ? {} : { q: undefined }) },
  });

export const createUser = (input: CreateUserInput): Promise<ApiUser> =>
  apiRequest<ApiUser>("/users", { method: "POST", body: input });

export const updateUser = (id: string, patch: UpdateUserInput): Promise<ApiUser> =>
  apiRequest<ApiUser>(`/users/${id}`, { method: "PATCH", body: patch });

/** Without `confirm` nothing changes: the answer says what deactivating would end. */
export const deactivateUser = (id: string, confirm = false): Promise<AccountAccessReport> =>
  apiRequest<AccountAccessReport>(`/users/${id}/deactivate`, {
    method: "POST",
    body: confirm ? { confirm: true } : {},
  });

export const activateUser = (id: string): Promise<ApiUser> =>
  apiRequest<ApiUser>(`/users/${id}/activate`, { method: "POST" });

/** The Super Admin types the account's email to confirm; the server compares it. */
export const deleteUser = (id: string, email: string): Promise<DeleteUserResult> =>
  apiRequest<DeleteUserResult>(`/users/${id}`, { method: "DELETE", body: { email } });
