import type { ApplicantProfile } from "@/types/user";

import { ApiError, apiRequest } from "./client";
import type { ApiUser } from "./types";
import type { PageMeta } from "./users";

// `/directory/*` management (Requirements v3 §3.2), Super Admin only: departments, offices and
// designations and people. (The public name lists the registration screen uses are in `directory.ts`.)

export type UnitKind = "Department" | "Office";

export interface DirectoryUnit {
  id: number;
  kind: UnitKind;
  name: string;
  shortCode?: string;
  school?: string;
  isActive: boolean;
}

export interface DirectoryDesignation {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UnitListParams {
  kind?: UnitKind;
  isActive?: boolean;
  q?: string;
}

export interface DesignationListParams {
  isActive?: boolean;
  q?: string;
}

export interface CreateUnitInput {
  kind: UnitKind;
  name: string;
  shortCode?: string;
  school?: string;
}

/** An empty `shortCode` or `school` (or `null`) removes the value. */
export interface UpdateUnitInput {
  name?: string;
  shortCode?: string | null;
  school?: string | null;
  isActive?: boolean;
}

export interface UpdateDesignationInput {
  name?: string;
  isActive?: boolean;
}

export const listUnits = async (params: UnitListParams = {}): Promise<DirectoryUnit[]> =>
  (
    await apiRequest<{ data: DirectoryUnit[] }>("/directory/units", {
      query: { ...params, q: params.q || undefined },
    })
  ).data;

export const createUnit = (input: CreateUnitInput): Promise<DirectoryUnit> =>
  apiRequest<DirectoryUnit>("/directory/units", { method: "POST", body: input });

export const updateUnit = (id: number, patch: UpdateUnitInput): Promise<DirectoryUnit> =>
  apiRequest<DirectoryUnit>(`/directory/units/${id}`, { method: "PATCH", body: patch });

export const deleteUnit = (id: number): Promise<void> =>
  apiRequest<void>(`/directory/units/${id}`, { method: "DELETE" });

export const deleteDesignation = (id: number): Promise<void> =>
  apiRequest<void>(`/directory/designations/${id}`, { method: "DELETE" });

export const listDesignations = async (
  params: DesignationListParams = {},
): Promise<DirectoryDesignation[]> =>
  (
    await apiRequest<{ data: DirectoryDesignation[] }>("/directory/designations", {
      query: { ...params, q: params.q || undefined },
    })
  ).data;

export const createDesignation = (name: string): Promise<DirectoryDesignation> =>
  apiRequest<DirectoryDesignation>("/directory/designations", { method: "POST", body: { name } });

export const updateDesignation = (
  id: number,
  patch: UpdateDesignationInput,
): Promise<DirectoryDesignation> =>
  apiRequest<DirectoryDesignation>(`/directory/designations/${id}`, {
    method: "PATCH",
    body: patch,
  });

/**
 * Why a department, office or designation cannot be switched off or deleted: who still uses it.
 * A refused delete also counts the requisitions and accounts, and names each person's email.
 */
export interface InUseDetails {
  people: { total: number; items: { id: string; fullName: string; email?: string }[] };
  authorities: {
    total: number;
    items: { id: string; personId: string; personName: string; type: string }[];
  };
  requisitions?: { total: number };
  accounts?: { total: number };
}

/** The usage the server reports with `DIRECTORY_ITEM_IN_USE` (409); `null` for any other error. */
export function inUseDetails(error: unknown): InUseDetails | null {
  if (!(error instanceof ApiError) || error.code !== "DIRECTORY_ITEM_IN_USE") return null;
  const details = error.details as Partial<InUseDetails> | undefined;
  if (!details?.people || !details.authorities) return null;
  return details as InUseDetails;
}

// --- people ------------------------------------------------------------------------------------

/** A person in the university records. The email is the key and does not change here. */
export interface DirectoryPerson {
  id: string;
  email: string;
  fullName: string;
  profile: ApplicantProfile;
  department?: { id: number; name: string };
  office?: { id: number; name: string };
  designation?: { id: number; name: string };
  registrationNumber?: string;
  mobile?: string;
  isActive: boolean;
  /** True once the person has an account (registered or created by a Super Admin). */
  hasAccount: boolean;
}

export interface PersonListParams {
  page?: number;
  pageSize?: number;
  q?: string;
  profile?: ApplicantProfile;
  /** A department or office: the people filed under it. */
  unitId?: number;
  isActive?: boolean;
}

export interface PersonPage {
  data: DirectoryPerson[];
  meta: PageMeta;
}

export interface CreatePersonInput {
  email: string;
  fullName: string;
  profile: ApplicantProfile;
  departmentId?: number;
  officeId?: number;
  designationId?: number;
  registrationNumber?: string;
  mobile?: string;
}

/** Only what changes is sent; `null` clears a unit, a designation, the number or the mobile. */
export interface UpdatePersonInput {
  fullName?: string;
  profile?: ApplicantProfile;
  departmentId?: number | null;
  officeId?: number | null;
  designationId?: number | null;
  registrationNumber?: string | null;
  mobile?: string | null;
}

/** What deactivating a person would end (and, with `confirm`, did end). */
export interface PersonAccessReport {
  /** `false` when the call only reported what deactivating would do. */
  deactivated: boolean;
  person: DirectoryPerson;
  hasAccount: boolean;
  authorities: {
    id: string;
    type: "DepartmentHead" | "OfficeHead";
    unit: { id: number; name: string };
  }[];
  /** Requisitions waiting for a recommendation in the units those authorities cover. */
  waitingRequisitions: { total: number; sample: { id: string; department?: string }[] };
}

/** For a mailbox that passes to a new holder: who the new holder is. */
export interface ResetAccountInput {
  fullName: string;
  designationId?: number;
  registrationNumber?: string;
  mobile?: string;
}

export interface ResetAccountResult {
  person: DirectoryPerson;
  /** True when a linked account existed and its credentials were cleared. */
  accountReset: boolean;
}

export const listPeople = (params: PersonListParams = {}): Promise<PersonPage> =>
  apiRequest<PersonPage>("/directory/people", {
    query: { ...params, q: params.q || undefined },
  });

export const createPerson = (input: CreatePersonInput): Promise<DirectoryPerson> =>
  apiRequest<DirectoryPerson>("/directory/people", { method: "POST", body: input });

export const getPerson = (id: string): Promise<DirectoryPerson> =>
  apiRequest<DirectoryPerson>(`/directory/people/${id}`);

export const updatePerson = (id: string, patch: UpdatePersonInput): Promise<DirectoryPerson> =>
  apiRequest<DirectoryPerson>(`/directory/people/${id}`, { method: "PATCH", body: patch });

/** Without `confirm` nothing changes: the answer says what deactivating would end. */
export const deactivatePerson = (id: string, confirm = false): Promise<PersonAccessReport> =>
  apiRequest<PersonAccessReport>(`/directory/people/${id}/deactivate`, {
    method: "POST",
    body: confirm ? { confirm: true } : {},
  });

export const reactivatePerson = (id: string): Promise<DirectoryPerson> =>
  apiRequest<DirectoryPerson>(`/directory/people/${id}/reactivate`, { method: "POST" });

export const resetPersonAccount = (
  id: string,
  input: ResetAccountInput,
): Promise<ResetAccountResult> =>
  apiRequest<ResetAccountResult>(`/directory/people/${id}/reset-account`, {
    method: "POST",
    body: input,
  });

/** The Super Admin types the person's first password; the person must change it at first sign-in. */
export const createPersonAccount = (id: string, password: string): Promise<ApiUser> =>
  apiRequest<ApiUser>(`/directory/people/${id}/account`, { method: "POST", body: { password } });

// --- CSV import with preview -------------------------------------------------------------------

export type ImportRowStatus = "add" | "update" | "unchanged" | "rejected";

export interface ImportIssue {
  code: string;
  message: string;
}

export interface ImportRow {
  /** Line of the file; the header is line 1. */
  line: number;
  email: string;
  fullName: string;
  status: ImportRowStatus;
  person?: {
    fullName?: string;
    profile?: ApplicantProfile;
    department?: string;
    office?: string;
    designation?: string;
    registrationNumber?: string;
    mobile?: string;
  };
  /** Old and new value of each changed field (update). */
  changes?: { field: string; from?: string; to?: string }[];
  warnings?: string[];
  error?: ImportIssue;
}

export interface ImportPreview {
  batchId: string;
  expiresAt: string;
  counts: Record<"total" | ImportRowStatus, number>;
  add: { data: ImportRow[] };
  update: { data: ImportRow[] };
  unchanged: { data: ImportRow[] };
  rejected: { data: ImportRow[] };
}

export interface ImportResult {
  batchId: string;
  appliedAt: string;
  counts: { added: number; updated: number; unchanged: number; rejected: number };
  rejected: { data: { line: number; email: string; error: ImportIssue }[] };
}

/** Checks a CSV and stores the preview for 30 minutes. Nothing is written yet. */
export const previewImport = (file: File): Promise<ImportPreview> => {
  const body = new FormData();
  body.append("file", file);
  return apiRequest<ImportPreview>("/directory/import/preview", { method: "POST", body });
};

/** Applies the valid rows of a preview in one transaction. A second call returns the same result. */
export const confirmImport = (batchId: string): Promise<ImportResult> =>
  apiRequest<ImportResult>(`/directory/import/${batchId}/confirm`, { method: "POST" });

/** The CSV template (header and two fictional rows). */
export const fetchImportTemplate = (): Promise<Blob> =>
  apiRequest<Blob>("/directory/template.csv", { responseType: "blob" });

// --- approval authorities ----------------------------------------------------------------------

export type AuthorityType = "DepartmentHead" | "OfficeHead";

export interface DirectoryAuthority {
  id: string;
  type: AuthorityType;
  person: { id: string; fullName: string; email: string };
  unit: { id: number; name: string; kind: UnitKind };
  isActive: boolean;
  createdAt: string;
  /** Email of the Super Admin who assigned it. */
  createdBy?: string;
  revokedAt?: string;
  /** Email of the Super Admin who ended it. */
  revokedBy?: string;
}

export interface AuthorityListParams {
  page?: number;
  pageSize?: number;
  personId?: string;
  unitId?: number;
  isActive?: boolean;
}

export interface AuthorityPage {
  data: DirectoryAuthority[];
  meta: PageMeta;
}

export interface AssignAuthorityInput {
  personId: string;
  unitId: number;
  /** Needed when the unit is not the person's own department or office. */
  confirmScope?: boolean;
}

export const listAuthorities = (params: AuthorityListParams = {}): Promise<AuthorityPage> =>
  apiRequest<AuthorityPage>("/directory/authorities", { query: { ...params } });

export const assignAuthority = (input: AssignAuthorityInput): Promise<DirectoryAuthority> =>
  apiRequest<DirectoryAuthority>("/directory/authorities", { method: "POST", body: input });

export const revokeAuthority = (id: string): Promise<DirectoryAuthority> =>
  apiRequest<DirectoryAuthority>(`/directory/authorities/${id}/revoke`, { method: "POST" });

/** True when the server asks the Super Admin to confirm a unit outside the person's own. */
export const needsScopeConfirmation = (error: unknown): boolean =>
  error instanceof ApiError && error.code === "SCOPE_CONFIRMATION_REQUIRED";
