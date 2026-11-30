import { useState } from "react";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { Link, Navigate, useSearchParams } from "react-router-dom";

import useMyRequisitions, {
  useInvalidateMyRequisitions,
} from "@/features/requisitions/hooks/useMyRequisitions";
import { saveApplication, type ExistingApplication } from "@/shared/api/requisitions";

import RequisitionForm, {
  type ApplicationRequest,
} from "@/features/requisitions/components/RequisitionForm";
import ApplicantHeader from "@/app/layout/ApplicantHeader";

import type { Requisition } from "@/types";

type Outcome = "draft" | "submitted" | "resubmitted";

/**
 * Page for submitting a transport requisition.
 *
 * This intentionally lives OUTSIDE the /admin route tree and the AdminLayout (no sidebar, no admin
 * navbar). `?resubmit=<id>` opens a requisition that was sent back, `?draft=<id>` continues a
 * saved draft. Everything that happens to the application after it is sent (status, routing,
 * notifications, the application number) is decided by the server.
 */
export default function ApplyRequisitionPage() {
  const { requisitions, isLoading } = useMyRequisitions();
  const invalidate = useInvalidateMyRequisitions();
  const [searchParams] = useSearchParams();

  // A draft created during this visit, so a failed submit does not leave a second draft behind
  // when the applicant tries again.
  const [sessionDraftId, setSessionDraftId] = useState<string | null>(null);
  const [done, setDone] = useState<{ requisition: Requisition; outcome: Outcome } | null>(null);

  const resubmitId = searchParams.get("resubmit");
  const draftParam = searchParams.get("draft");
  const openId = resubmitId ?? draftParam;
  const openStatus = resubmitId ? "Information Requested" : "Draft";
  const opened = openId
    ? requisitions.find((item) => item.id === openId && item.status === openStatus)
    : undefined;

  if (openId && !opened && !done) {
    return isLoading ? (
      <div className="min-h-screen bg-surface">
        <ApplicantHeader active="apply" />
        <p className="mt-16 text-center text-sm text-text-muted">Loading your requisition…</p>
      </div>
    ) : (
      <Navigate to="/my-requisitions" replace />
    );
  }

  const existing: ExistingApplication | undefined = opened
    ? { id: opened.id, status: openStatus }
    : sessionDraftId
      ? { id: sessionDraftId, status: "Draft" }
      : undefined;

  async function handleSave({ mode, input, file }: ApplicationRequest) {
    const requisition = await saveApplication({
      mode,
      input,
      file,
      existing,
      onDraftSaved: setSessionDraftId,
    });
    await invalidate();
    setDone({
      requisition,
      outcome: mode === "draft" ? "draft" : resubmitId ? "resubmitted" : "submitted",
    });
  }

  return (
    <div className="min-h-screen bg-surface">
      <ApplicantHeader active="apply" />

      <main className="mx-auto max-w-3xl px-4 py-10">
        {done ? (
          <div className="rounded-lg border border-border bg-white p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-bg">
              <span className="text-2xl text-success">✓</span>
            </div>

            <h2 className="mt-4 text-xl font-semibold text-text">
              {done.outcome === "draft"
                ? "Draft saved"
                : done.outcome === "resubmitted"
                  ? "Requisition resubmitted"
                  : "Requisition submitted"}
            </h2>

            <p className="mt-2 text-sm text-text-muted">
              Reference ID: <span className="font-medium text-text">{done.requisition.id}</span>
            </p>

            <p className="mt-1 text-sm text-text-muted">
              {done.outcome === "draft"
                ? "Your draft is saved. Continue it from My Requisitions whenever you are ready."
                : done.requisition.status === "Pending Recommendation"
                  ? "It has been sent to your Department/Office Head for recommendation. You'll be contacted using the phone number you provided once a decision is made."
                  : "The transport office has been notified and will review your request. You'll be contacted using the phone number you provided once a decision is made."}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {openId ? null : (
                <button
                  type="button"
                  onClick={() => {
                    setDone(null);
                    setSessionDraftId(null);
                  }}
                  className={buttonClass("primary")}
                >
                  Submit another requisition
                </button>
              )}

              <Link
                to="/my-requisitions"
                className="h-10 rounded-md border border-border px-4 text-sm font-medium leading-10 text-secondary hover:bg-surface"
              >
                View My Requisitions
              </Link>
            </div>
          </div>
        ) : (
          <RequisitionForm
            key={opened?.id ?? "new"}
            {...(opened ? { initial: opened } : {})}
            onSave={handleSave}
            onCancel={() => window.history.back()}
          />
        )}
      </main>
    </div>
  );
}
