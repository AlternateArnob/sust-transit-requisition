import { useState } from "react";

import type { Requisition } from "@/types";
import { errorMessage } from "@/shared/api/client";
import type { DriverDutySlips } from "@/shared/api/slips";
import { canGenerateSlips } from "@/features/slips/utils/dutySlipUtils";
import { useDutySlipGroups } from "@/features/slips/hooks/useSlips";
import { SECTION_TITLE, SECTION_WRAP } from "./application/formTheme";
import { SMALL_ACTION_BUTTON_CLASS } from "@/shared/ui/formStyles";

interface DutySlipsSectionProps {
  requisition: Requisition;
  /** Transport Administrator: confirmation slip, and generate or regenerate a duty slip. */
  canGenerate: boolean;
  /** Transport In-Charge: a copy of the current driver slip; nothing is recorded. */
  canDownloadDriverSlip: boolean;
  /** Each rejects with the server's `ApiError`; this section shows its message. */
  onGenerateConfirmationSlip?: () => Promise<unknown>;
  onGenerateDutySlip?: (driverId: string) => Promise<unknown>;
  onDownloadDriverSlip?: (driverId: string) => Promise<unknown>;
}

/** The newest slip that has not been superseded, and the superseded ones, newest first. */
function splitHistory(group: DriverDutySlips) {
  const newestFirst = [...group.slips].sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
  return {
    current: newestFirst.find((slip) => !slip.superseded),
    superseded: newestFirst.filter((slip) => slip.superseded),
  };
}

export default function DutySlipsSection({
  requisition,
  canGenerate,
  canDownloadDriverSlip,
  onGenerateConfirmationSlip,
  onGenerateDutySlip,
  onDownloadDriverSlip,
}: DutySlipsSectionProps) {
  // Which drivers' superseded-slip history is expanded.
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slipsGeneratable = canGenerateSlips(requisition);
  const {
    groups,
    isLoading,
    error: loadError,
  } = useDutySlipGroups(requisition.id, slipsGeneratable);

  async function run(action: (() => Promise<unknown>) | undefined) {
    if (!action) return;
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={SECTION_WRAP}>
      <h2 className={`${SECTION_TITLE} mb-3`}>Documents</h2>

      {canGenerate &&
        (slipsGeneratable ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(onGenerateConfirmationSlip)}
            className="mb-3 h-9 rounded-md border border-form-rule px-3 text-sm font-medium text-secondary hover:bg-surface disabled:opacity-50"
          >
            Download Confirmation Slip
          </button>
        ) : (
          <p className="mb-3 text-sm text-form-muted">
            Confirmation slip becomes available once at least one trip is approved.
          </p>
        ))}

      {error && (
        <p role="alert" className="mb-3 text-sm text-error">
          {error}
        </p>
      )}

      {loadError ? (
        <p role="alert" className="text-sm text-error">
          {errorMessage(loadError)}
        </p>
      ) : !slipsGeneratable ? (
        <p className="text-sm text-form-muted">
          Duty slips become available once trips are approved and have a driver.
        </p>
      ) : isLoading ? (
        <p className="text-sm text-form-muted">Loading duty slips…</p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-form-muted">
          No approved trip has a driver yet — duty slips become available once one does.
        </p>
      ) : (
        <div className="space-y-2">
          {groups.map((group) => {
            const { current, superseded } = splitHistory(group);
            const canIssue = group.eligibleTrips.length > 0;
            const historyOpen = !!expandedHistory[group.driverId];

            function handleGenerateClick() {
              // Regenerating replaces a slip a driver may already be holding a printed copy of;
              // first-time generation has nothing to supersede.
              if (
                current &&
                !window.confirm(
                  `${group.driverName || "This driver"} already has a duty slip. ` +
                    "Regenerating will mark the current one Superseded. Continue?",
                )
              ) {
                return;
              }
              void run(() => onGenerateDutySlip?.(group.driverId) ?? Promise.resolve());
            }

            return (
              <div key={group.driverId} className="rounded-md border border-form-rule px-3 py-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-form-ink">
                      {group.driverName || "Unknown Driver"}
                    </p>

                    <p className="text-xs text-form-muted">
                      {group.eligibleTrips.length} assigned day(s)
                      {group.driverDesignation ? ` · ${group.driverDesignation}` : ""}
                    </p>

                    {current && (
                      <span
                        className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          current.stale
                            ? "bg-warning-bg text-form-warn-text"
                            : "bg-success-bg text-success"
                        }`}
                      >
                        {current.stale ? "Vehicle changed — regenerate" : "Active"}
                      </span>
                    )}
                  </div>

                  {canIssue && canDownloadDriverSlip && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(() => onDownloadDriverSlip?.(group.driverId) ?? Promise.resolve())
                      }
                      className={SMALL_ACTION_BUTTON_CLASS}
                    >
                      Download Driver Slip
                    </button>
                  )}

                  {canIssue && canGenerate && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGenerateClick}
                      className={SMALL_ACTION_BUTTON_CLASS}
                    >
                      {current ? "Regenerate Duty Slip" : "Generate Duty Slip"}
                    </button>
                  )}
                </div>

                {superseded.length > 0 && (
                  <div className="mt-2 border-t border-form-rule pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHistory((existing) => ({
                          ...existing,
                          [group.driverId]: !existing[group.driverId],
                        }))
                      }
                      className="text-xs font-medium text-secondary hover:underline"
                    >
                      {historyOpen ? "Hide" : "Show"} slip history ({superseded.length} superseded)
                    </button>

                    {historyOpen && (
                      <ul className="mt-2 space-y-1">
                        {superseded.map((slip) => (
                          <li
                            key={slip.id}
                            className="flex items-center justify-between text-xs text-form-muted"
                          >
                            <span>Generated {new Date(slip.generatedAt).toLocaleString()}</span>
                            <span className="inline-flex rounded-full bg-error-bg px-2 py-0.5 font-medium text-error">
                              Superseded — see new slip
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
