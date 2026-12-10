import type { ReactNode } from "react";

import Button from "./Button";
import Modal from "./Modal";

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  /** Text of the confirming button. Defaults to "Confirm". */
  confirmLabel?: string;
  /** `danger` for deletes and other actions that cannot be undone. */
  tone?: "primary" | "danger";
}

interface ConfirmDialogProps extends ConfirmOptions {
  onConfirm: () => void;
  onCancel: () => void;
}

/** A yes/no question in the app's own dialog, in place of the browser's `window.confirm`. */
export default function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  tone = "primary",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal title={title} onClose={onCancel}>
      <div className="space-y-5">
        <div className="text-sm text-text">{message}</div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={tone === "danger" ? "dangerSolid" : "primary"} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
