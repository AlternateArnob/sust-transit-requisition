import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
  /** Remove the default padding (e.g. for a card that wraps a table). */
  flush?: boolean;
}

/** White rounded container with a light border and soft shadow. */
export default function Card({ children, className = "", flush = false }: CardProps) {
  return (
    <div
      className={`rounded-lg border border-border bg-white shadow-sm ${
        flush ? "" : "p-5"
      } ${className}`}
    >
      {children}
    </div>
  );
}
