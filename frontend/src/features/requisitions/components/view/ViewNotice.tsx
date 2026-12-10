import type { ReactNode } from "react";

export type ViewNoticeTone = "warning" | "info";

const TONE_CLASS: Record<ViewNoticeTone, string> = {
  warning: "border-form-warn-border bg-form-warn-bg text-form-warn-text",
  info: "border-form-rule bg-surface text-form-ink",
};

interface ViewNoticeProps {
  title: string;
  /** The note itself, shown under the title. */
  children?: ReactNode;
  tone?: ViewNoticeTone;
  /** Shown under the note, e.g. an "Edit and Resubmit" button. */
  action?: ReactNode;
}

/**
 * A note pinned under the masthead of the requisition view: a send-back, a returned-for-correction
 * note or the head's own recommendation message. One look for all of them, for every role.
 */
export default function ViewNotice({ title, children, tone = "warning", action }: ViewNoticeProps) {
  return (
    <div role="note" className={`rounded-md border px-4 py-3 text-sm ${TONE_CLASS[tone]}`}>
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-1">{children}</div> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
