import type { GuardConflict } from "@/shared/api/guardConflict";

interface GuardConflictNoticeProps {
  conflict: GuardConflict;
}

/**
 * An allocation-guard refusal (Part 1 §11.9) as the server reported it: its own sentence, then the
 * rules the vehicle breaks, or the trips that must be reassigned first. Nothing is worked out here.
 */
export default function GuardConflictNotice({ conflict }: GuardConflictNoticeProps) {
  const { message, blockers, allocations } = conflict;

  return (
    <div role="alert" className="rounded-md border border-error/30 bg-error-bg/50 px-3 py-2">
      <p className="text-sm text-error">{message}</p>

      {blockers.length > 0 && (
        <ul className="mt-2 space-y-0.5">
          {blockers.map((blocker) => (
            <li key={blocker} className="text-xs text-error">
              ✕ {blocker}
            </li>
          ))}
        </ul>
      )}

      {allocations.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-medium text-error">Trips to reassign first</p>
          <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">
            {allocations.map((allocation) => (
              <li key={allocation.allocationId} className="text-xs text-error">
                {allocation.requisitionId} · {allocation.date} · {allocation.startTime}–
                {allocation.endTime}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
