import { Download, FileDown } from "lucide-react";
import { useState } from "react";

import { useDutySlipGroups } from "@/features/slips/hooks/useSlips";
import { canGenerateSlips } from "@/features/slips/utils/dutySlipUtils";
import { errorMessage } from "@/shared/api/client";
import type { DriverDutySlips } from "@/shared/api/slips";
import Button from "@/shared/ui/Button";
import { FORM_SECTION_CLASS, FORM_SECTION_TITLE_CLASS } from "@/shared/ui/formStyles";
import useConfirm from "@/shared/ui/useConfirm";
import { formatDateTime } from "@/shared/utils/date";
import type { Requisition } from "@/types";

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
  const { confirm, confirmDialog } = useConfirm();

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
    <div className={FORM_SECTION_CLASS}>
      <h2 className={`${FORM_SECTION_TITLE_CLASS} mb-3`}>Documents</h2>

      {canGenerate &&
        (slipsGeneratable ? (
          <Button
            icon={Download}
            variant="secondary"
            className="mb-3"
            disabled={busy}
            onClick={() => void run(onGenerateConfirmationSlip)}
          >
            Download Confirmation Slip
          </Button>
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

            async function handleGenerateClick() {
              // Regenerating replaces a slip a driver may already be holding a printed copy of;
              // first-time generation has nothing to supersede.
              if (
                current &&
                !(await confirm({
                  title: "Regenerate duty slip",
                  message: `${group.driverName || "This driver"} already has a duty slip. Regenerating will mark the current one Superseded.`,
                  confirmLabel: "Regenerate",
                }))
              ) {
                return;
              }
              await run(() => onGenerateDutySlip?.(group.driverId) ?? Promise.resolve());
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
                    <Button
                      icon={Download}
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void run(() => onDownloadDriverSlip?.(group.driverId) ?? Promise.resolve())
                      }
                    >
                      Download Driver Slip
                    </Button>
                  )}

                  {canIssue && canGenerate && (
                    <Button
                      icon={FileDown}
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleGenerateClick()}
                    >
                      {current ? "Regenerate Duty Slip" : "Generate Duty Slip"}
                    </Button>
                  )}
                </div>

                {superseded.length > 0 && (
                  <div className="mt-2 border-t border-form-rule pt-2">
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() =>
                        setExpandedHistory((existing) => ({
                          ...existing,
                          [group.driverId]: !existing[group.driverId],
                        }))
                      }
                    >
                      {historyOpen ? "Hide" : "Show"} slip history ({superseded.length} superseded)
                    </Button>

                    {historyOpen && (
                      <ul className="mt-2 space-y-1">
                        {superseded.map((slip) => (
                          <li
                            key={slip.id}
                            className="flex items-center justify-between text-xs text-form-muted"
                          >
                            <span>Generated {formatDateTime(slip.generatedAt)}</span>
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
      {confirmDialog}
    </div>
  );
}
