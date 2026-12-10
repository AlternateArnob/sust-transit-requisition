import type { Requisition, RequisitionType } from "@/types";

import { apiRequest } from "./client";

// The Transport Office's side of `/requisitions` (Part 1 §12.9): the role-aware list, one
// requisition in full, and the whole-application actions. The server decides the status of every
// transition; the client only sends the request and shows the answer.

export type AdminTab = "queue" | "approved" | "rejected" | "all";

export interface AdminRequisitionQuery {
  tab: AdminTab;
  type?: RequisitionType | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface AdminRequisitionPage {
  data: Requisition[];
  meta: PageMeta;
}

/** Never contains drafts. The queue tab is scoped to the caller's role by the server. */
export const listAdminRequisitions = (
  query: AdminRequisitionQuery,
): Promise<AdminRequisitionPage> =>
  apiRequest<AdminRequisitionPage>("/admin/requisitions", {
    query: { tab: query.tab, type: query.type, page: query.page, pageSize: query.pageSize },
  });

/** One requisition for the Transport Office, with the mileage recorded for its trips. */
export interface AdminRequisitionDetail extends Requisition {
  mileageEntries: { tripId: string; distanceKm: number; recordedAt: string }[];
}

export const getAdminRequisition = (id: string): Promise<AdminRequisitionDetail> =>
  apiRequest<AdminRequisitionDetail>(`/admin/requisitions/${id}`);

/** Transport In-Charge: every trip needs a vehicle first (409 otherwise). */
export const forwardToAdministrator = (id: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}/forward`, { method: "POST" });

/** Transport In-Charge: the note is optional. Releases the allocations. */
export const sendBackToApplicant = (id: string, note?: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}/send-back-to-applicant`, {
    method: "POST",
    body: note?.trim() ? { note: note.trim() } : {},
  });

/** Transport Administrator: the remarks are required. Releases the allocations. */
export const sendBackToInCharge = (id: string, remarks: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}/send-back-to-in-charge`, {
    method: "POST",
    body: { remarks: remarks.trim() },
  });
