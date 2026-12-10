interface SpinnerProps {
  /** Text read by screen readers and shown beside the spinner. */
  label?: string;
  className?: string;
}

/** Small spinning ring with a label, for anything still loading. */
export default function Spinner({ label = "Loading…", className = "" }: SpinnerProps) {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 text-sm text-text-muted ${className}`}
    >
      <span
        aria-hidden="true"
        className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-primary"
      />
      {label}
    </span>
  );
}
