import { X } from "lucide-react";

import Button from "@/shared/ui/Button";
import Input from "@/shared/ui/Input";
import Select from "@/shared/ui/Select";
import { REJECTION_REASONS, type RejectionReason } from "@/types";

interface RejectTripFormProps {
  reason: RejectionReason;
  remarks: string;
  onReasonChange: (reason: RejectionReason) => void;
  onRemarksChange: (remarks: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function RejectTripForm({
  reason,
  remarks,
  onReasonChange,
  onRemarksChange,
  onCancel,
  onConfirm,
}: RejectTripFormProps) {
  return (
    <div className="mt-3 space-y-2 rounded-md border border-form-rule bg-surface p-3">
      <div>
        <label className="mb-1 block text-xs font-medium text-form-muted">Rejection Reason</label>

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

      <div>
        <label className="mb-1 block text-xs font-medium text-form-muted">Remarks (optional)</label>

        <Input
          type="text"
          value={remarks}
          onChange={(event) => onRemarksChange(event.target.value)}
        />
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>

        <Button icon={X} variant="dangerSolid" size="sm" onClick={onConfirm}>
          Confirm Reject
        </Button>
      </div>
    </div>
  );
}
