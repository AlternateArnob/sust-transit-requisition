import type { ReactNode } from "react";

import SustLogo from "@/shared/ui/SustLogo";

interface StatusPageProps {
  code: string;
  title: string;
  message: ReactNode;
  action?: ReactNode;
}

/** Full-page message used by the "not found" and "something went wrong" screens. */
export default function StatusPage({ code, title, message, action }: StatusPageProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-white p-8 text-center shadow-sm">
        <SustLogo heightClass="h-14" className="mx-auto block" />
        <p className="mt-6 text-sm font-semibold tracking-wide text-text-muted">{code}</p>
        <h1 className="mt-1 text-2xl font-semibold text-text">{title}</h1>
        <div className="mt-3 text-sm text-text-muted">{message}</div>
        {action ? <div className="mt-6 flex justify-center gap-2">{action}</div> : null}
      </div>
    </main>
  );
}
