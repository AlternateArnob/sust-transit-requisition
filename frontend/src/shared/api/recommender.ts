import type { RejectionReason, Requisition } from "@/types";

import { apiRequest } from "./client";

// `/recommender/*` and the Department Head's actions on `/requisitions/:id` (Part 1 §12.8). The
// server decides what is in a head's scope; a requisition outside it is a 404, a wrong state a 409.

/** Pending Recommendation in the head's scope, oldest first. */
export const listInbox = async (): Promise<Requisition[]> =>
  (await apiRequest<{ data: Requisition[] }>("/recommender/inbox")).data;

/** "Recommended by me", most recent first. */
export const listHistory = async (): Promise<Requisition[]> =>
  (await apiRequest<{ data: Requisition[] }>("/recommender/history")).data;

export const inboxCount = async (): Promise<number> =>
  (await apiRequest<{ count: number }>("/recommender/inbox/count")).count;

export const recommend = (id: string, message?: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}/recommend`, {
    method: "POST",
    body: message?.trim() ? { message: message.trim() } : {},
  });

export const rejectRequisition = (
  id: string,
  reason: RejectionReason,
  remarks?: string,
): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}/reject`, {
    method: "POST",
    body: { reason, ...(remarks?.trim() ? { remarks: remarks.trim() } : {}) },
  });

/** The note is required for a Department Head. */
export const sendBackToApplicant = (id: string, remarks: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}/send-back-to-applicant`, {
    method: "POST",
    body: { remarks: remarks.trim() },
  });
