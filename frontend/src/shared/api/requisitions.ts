import type { RequestedVehicleCategory, Requisition, RequisitionType } from "@/types";

import { apiRequest } from "./client";

// The applicant's side of `/requisitions` (Part 1 §12.7). The server decides the status, the
// requester, the application number and the route text; the client sends what the person typed.

/** One trip as the form collects it. Blank date and times go as `null` (a draft may be incomplete). */
export interface TripInput {
  /** Reuses the same trip when a draft or a returned requisition is edited. */
  id?: string;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  vehicleCategory: RequestedVehicleCategory;
  /** Personal requisitions: where to. The server builds "Campus to X and Return to Campus". */
  destination?: string;
  /** Departmental/Official and Club: the whole route, stops separated by `->`. */
  routeText?: string;
}

/** The person who travels, when it is not the requester ("Same as requester" unchecked). */
export interface TransportUserInput {
  fullName?: string;
  designation?: string;
  mobile?: string;
}

export interface RequisitionInput {
  requisitionType: RequisitionType;
  purpose: string;
  declarationConfirmed: boolean;
  transportUser?: TransportUserInput;
  trips: TripInput[];
}

export type SaveMode = "draft" | "submit";

/** A requisition the applicant is continuing (a draft) or correcting (sent back). */
export interface ExistingApplication {
  id: string;
  status: "Draft" | "Information Requested";
}

export const nextApplicationNumber = async (): Promise<string> =>
  (await apiRequest<{ applicationNumber: string }>("/requisitions/next-number")).applicationNumber;

export const listMyRequisitions = async (): Promise<Requisition[]> =>
  (await apiRequest<{ data: Requisition[] }>("/requisitions/mine")).data;

export const getRequisition = (id: string): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}`);

export const deleteDraft = (id: string): Promise<void> =>
  apiRequest<void>(`/requisitions/${id}`, { method: "DELETE" });

const createRequisition = (mode: SaveMode, input: RequisitionInput): Promise<Requisition> =>
  apiRequest<Requisition>("/requisitions", { method: "POST", body: { mode, ...input } });

const updateDraft = (id: string, input: RequisitionInput): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}`, { method: "PUT", body: input });

const submitDraft = (id: string, declarationConfirmed: boolean): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}/submit`, {
    method: "POST",
    body: { declarationConfirmed },
  });

const resubmit = (id: string, input: RequisitionInput): Promise<Requisition> =>
  apiRequest<Requisition>(`/requisitions/${id}/resubmit`, {
    method: "PUT",
    body: { mode: "submit", ...input },
  });

/** Attaches (or replaces) the supporting document; only a draft or a sent-back requisition accepts it. */
export function uploadSupportingDocument(id: string, file: File): Promise<Requisition> {
  const body = new FormData();
  body.append("file", file);
  return apiRequest<Requisition>(`/requisitions/${id}/supporting-document`, {
    method: "POST",
    body,
  });
}

export interface SaveApplicationArgs {
  mode: SaveMode;
  input: RequisitionInput;
  /** A document chosen in this session; one already on the server is left alone. */
  file?: File | undefined;
  existing?: ExistingApplication | undefined;
  /**
   * Called as soon as the requisition exists as a draft on the server, so a later failure in the same
   * save (a validation error on submit) does not make the next attempt create a second draft.
   */
  onDraftSaved?: ((id: string) => void) | undefined;
}

/**
 * Saves the application in as few calls as the API allows.
 *  - Corrected requisition (sent back): a new document first, then `PUT /resubmit` (it takes no file).
 *  - Submit with a document: the draft is saved, the document is attached, then the draft is submitted
 *    (a document can only be attached before the requisition is submitted).
 *  - Submit without a document: one call, or a draft edit followed by the submit.
 *  - Save draft: one call, plus the document if there is one.
 * The result is the server's requisition: its `id` is the real application number and its `status`
 * says where the application went.
 */
export async function saveApplication(args: SaveApplicationArgs): Promise<Requisition> {
  const { mode, input, file, existing, onDraftSaved } = args;

  if (existing?.status === "Information Requested") {
    if (file) await uploadSupportingDocument(existing.id, file);
    return resubmit(existing.id, input);
  }

  if (mode === "submit" && !file && !existing) return createRequisition("submit", input);

  const saved = existing
    ? await updateDraft(existing.id, input)
    : await createRequisition("draft", input);
  onDraftSaved?.(saved.id);

  const withDocument = file ? await uploadSupportingDocument(saved.id, file) : saved;
  return mode === "submit" ? submitDraft(saved.id, input.declarationConfirmed) : withDocument;
}
