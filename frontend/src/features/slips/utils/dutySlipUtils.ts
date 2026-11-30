import type { Requisition } from "@/types";

/**
 * Whether the requisition is far enough along to show the slip buttons. Once every trip is done the
 * slips stay available (history does not disappear). The server decides for real: it answers `409`
 * until at least one trip has been approved.
 */
export function canGenerateSlips(requisition: Requisition): boolean {
  return (
    requisition.status === "Approved" ||
    requisition.status === "Partially Approved" ||
    requisition.status === "Completed" ||
    requisition.status === "Ready for Accounts"
  );
}
