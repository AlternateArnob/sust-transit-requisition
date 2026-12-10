import type { Requisition } from "@/types";

/** Who is looking at an application: decides which parts of the shared view are shown. */
export type ApplicationViewer = "applicant" | "recommender" | "transport";

export interface ViewOptions {
  /** The recommendation as recorded: the head, their message and signature. */
  showRecommendation: boolean;
  /** The vehicle and driver on each trip, when the server has sent them. */
  showAllocation: boolean;
  /** The dated steps the application has been through. */
  showHistory: boolean;
}

/**
 * What each role sees. The applicant sees their own application with the recommendation result;
 * a head sees what they are deciding on (the recommendation box is their own action, not part of
 * the view); the Transport roles and Super Admin see everything, including the history.
 */
export function viewOptions(viewer: ApplicationViewer): ViewOptions {
  switch (viewer) {
    case "applicant":
      return { showRecommendation: true, showAllocation: true, showHistory: false };
    case "recommender":
      return { showRecommendation: false, showAllocation: false, showHistory: false };
    case "transport":
      return { showRecommendation: true, showAllocation: true, showHistory: true };
  }
}

/** Shown in every role's Documents section until the confirmation slip can be downloaded. */
export const CONFIRMATION_SLIP_PENDING =
  "The confirmation slip becomes available once the Transport Administrator approves at least one trip.";

export type DocumentKind = "image" | "pdf" | "other";

/** How the supporting document is previewed, decided by its file name. */
export function documentKind(name: string | undefined): DocumentKind {
  const extension = name?.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(extension)) return "image";
  if (extension === "pdf") return "pdf";
  return "other";
}

export interface HistoryEvent {
  key: string;
  label: string;
  at: string;
  note?: string;
}

/**
 * The dated steps recorded on the requisition itself, oldest first. A send-back is cleared when the
 * applicant resubmits, so only the latest one is known here.
 */
export function historyEvents(requisition: Requisition): HistoryEvent[] {
  const events: HistoryEvent[] = [
    { key: "submitted", label: "Submitted", at: requisition.createdAt },
  ];
  if (requisition.recommendedAt) {
    events.push({
      key: "recommended",
      label: `Recommended${requisition.recommenderName ? ` by ${requisition.recommenderName}` : ""}`,
      at: requisition.recommendedAt,
      ...(requisition.recommenderMessage ? { note: requisition.recommenderMessage } : {}),
    });
  }
  if (requisition.sentBackAt) {
    events.push({
      key: "sent-back",
      label: `Sent back${requisition.sentBackBy ? ` by ${requisition.sentBackBy}` : ""}`,
      at: requisition.sentBackAt,
      ...(requisition.sendBackNote ? { note: requisition.sendBackNote } : {}),
    });
  }
  if (requisition.resubmittedAt) {
    events.push({ key: "resubmitted", label: "Resubmitted", at: requisition.resubmittedAt });
  }
  return events.sort((a, b) => a.at.localeCompare(b.at));
}
