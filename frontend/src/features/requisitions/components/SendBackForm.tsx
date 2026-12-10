import { Undo2 } from "lucide-react";

import Button from "@/shared/ui/Button";
import Select from "@/shared/ui/Select";
import { REJECTION_REASONS, type RejectionReason } from "@/types";

/**
 * Small shared form for the two "send the whole application back" flows.
 * `withReason` toggles the FRD-defined reason dropdown (used for
 * Transport In Charge → applicant, which reuses the recommender's
 * rejection-reason vocabulary); the Administrator → Transport In Charge
 * send-back is free-text remarks only, since the FRD doesn't define
 * fixed categories for that transition.
 */
export default function SendBackForm({
  withReason,
  reason,
  onReasonChange,
  remarks,
  onRemarksChange,
  onCancel,
  onConfirm,
  noteOptional = false,
}: {
  noteOptional?: boolean;
  withReason: boolean;
  reason?: RejectionReason;
  onReasonChange?: (reason: RejectionReason) => void;
  remarks: string;
  onRemarksChange: (remarks: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="space-y-2 rounded-md border border-form-rule bg-white p-3">
      {withReason && reason && onReasonChange && (
        <div>
          <label className="mb-1 block text-xs font-medium text-form-muted">Reason</label>

          <Select
            value={reason}
            onChange={(event) => onReasonChange(event.target.value as RejectionReason)}
          >
            {REJECTION_REASONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>
      )}

      <div>
        <label className="mb-1 block text-xs font-medium text-form-muted">
          {noteOptional ? "Note to applicant (optional)" : "Remarks (required)"}
        </label>

        <textarea
          value={remarks}
          onChange={(event) => onRemarksChange(event.target.value)}
          rows={2}
          placeholder={noteOptional ? "Explain what the applicant should correct" : undefined}
          className="w-full rounded-md border border-form-rule px-3 py-2 text-sm text-form-ink outline-none focus:border-secondary focus:ring-1 focus:ring-secondary"
        />
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>

        <Button
          icon={Undo2}
          variant="dangerSolid"
          size="sm"
          disabled={!noteOptional && !remarks.trim()}
          onClick={onConfirm}
        >
          Confirm Send Back
        </Button>
      </div>
    </div>
  );
}
