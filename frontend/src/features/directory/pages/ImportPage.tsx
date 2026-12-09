import { useState } from "react";
import { Link } from "react-router-dom";

import { errorMessage } from "@/shared/api/client";
import {
  confirmImport,
  fetchImportTemplate,
  previewImport,
  type ImportPreview,
  type ImportResult,
  type ImportRow,
  type ImportRowStatus,
} from "@/shared/api/directoryAdmin";
import { buttonClass } from "@/shared/ui/buttonStyles";
import {
  EMPTY_STATE_CLASS,
  ERROR_BANNER_CLASS,
  TABLE_CARD_CLASS,
  TABLE_HEAD_CLASS,
} from "@/shared/ui/formStyles";
import PageTitle from "@/shared/ui/PageTitle";

const TABS: { status: ImportRowStatus; label: string }[] = [
  { status: "add", label: "To add" },
  { status: "update", label: "To update" },
  { status: "unchanged", label: "Unchanged" },
  { status: "rejected", label: "Rejected" },
];

/** What a row would become, in one line. */
function describeRow(row: ImportRow): string {
  if (row.status === "rejected") return row.error?.message ?? "Rejected.";
  if (row.status === "update") {
    return (row.changes ?? [])
      .map((change) => `${change.field}: ${change.from ?? "—"} → ${change.to ?? "—"}`)
      .join("; ");
  }
  const person = row.person;
  if (!person) return "";
  return [
    person.profile,
    person.department ?? person.office,
    person.designation,
    person.registrationNumber,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Imports the university records from a CSV (Super Admin). The file is checked first and nothing is
 * written: the preview lists what would be added, updated, left alone and rejected (with the reason
 * for each rejected line). Only after the Super Admin confirms are the valid rows applied, all in
 * one transaction.
 */
export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [tab, setTab] = useState<ImportRowStatus>("add");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePreview() {
    if (!file) return;
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const next = await previewImport(file);
      setPreview(next);
      setTab(
        next.counts.rejected > 0 && next.counts.add + next.counts.update === 0 ? "rejected" : "add",
      );
    } catch (caught) {
      setPreview(null);
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    if (!preview) return;
    setError(null);
    setBusy(true);
    try {
      setResult(await confirmImport(preview.batchId));
      setPreview(null);
      setFile(null);
    } catch (caught) {
      // An expired preview cannot be confirmed: start again from the file.
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleTemplate() {
    setError(null);
    try {
      const blob = await fetchImportTemplate();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "directory-template.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const rows = preview ? preview[tab].data : [];
  const importable = preview ? preview.counts.add + preview.counts.update : 0;

  return (
    <div className="space-y-6">
      <PageTitle
        title="Import people"
        subtitle="Upload a CSV of the university's people. You see exactly what would change before anything is saved."
        actions={
          <Link to="/admin/directory/people" className={buttonClass("secondary")}>
            Back to People
          </Link>
        }
      />

      {error ? <p className={ERROR_BANNER_CLASS}>{error}</p> : null}

      <section className="space-y-3 rounded-lg border border-border bg-white p-4">
        <h2 className="text-base font-semibold text-text">1. Choose the file</h2>
        <p className="text-sm text-text-muted">
          UTF-8 CSV, at most 1 MB and 2,000 rows. Start from the template if you are unsure of the
          columns.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPreview(null);
              setResult(null);
            }}
            className="text-sm"
          />
          <button
            type="button"
            onClick={() => void handlePreview()}
            disabled={!file || busy}
            className={buttonClass("primary")}
          >
            {busy && !preview ? "Checking…" : "Check file"}
          </button>
          <button
            type="button"
            onClick={() => void handleTemplate()}
            className={buttonClass("secondary")}
          >
            Download template
          </button>
        </div>
      </section>

      {preview ? (
        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <h2 className="text-base font-semibold text-text">2. Check what would change</h2>
          <p className="text-sm text-text-muted">
            {preview.counts.total} rows: {preview.counts.add} to add, {preview.counts.update} to
            update, {preview.counts.unchanged} unchanged, {preview.counts.rejected} rejected. This
            check is kept until {new Date(preview.expiresAt).toLocaleTimeString()}.
          </p>

          <div className="flex flex-wrap gap-2" role="tablist">
            {TABS.map((item) => (
              <button
                key={item.status}
                type="button"
                role="tab"
                aria-selected={tab === item.status}
                onClick={() => setTab(item.status)}
                className={buttonClass(tab === item.status ? "primary" : "secondary", "sm")}
              >
                {item.label} ({preview.counts[item.status]})
              </button>
            ))}
          </div>

          {rows.length === 0 ? (
            <p className={EMPTY_STATE_CLASS}>Nothing in this list.</p>
          ) : (
            <div className={TABLE_CARD_CLASS}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className={TABLE_HEAD_CLASS}>
                    <tr>
                      <th className="px-4 py-3 font-semibold">Line</th>
                      <th className="px-4 py-3 font-semibold">Person</th>
                      <th className="px-4 py-3 font-semibold">
                        {tab === "rejected" ? "Why" : tab === "update" ? "Changes" : "Record"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr
                        key={`${row.line}-${row.email}`}
                        className={`border-t border-border ${index % 2 === 1 ? "bg-surface" : "bg-white"}`}
                      >
                        <td className="px-4 py-3 text-text-muted">{row.line}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-text">{row.fullName || "—"}</div>
                          <div className="text-xs text-text-muted">{row.email}</div>
                        </td>
                        <td className="px-4 py-3 text-text-muted">
                          {describeRow(row)}
                          {row.warnings?.map((warning) => (
                            <div key={warning} className="text-xs text-warning">
                              {warning}
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-muted">
              {preview.counts.rejected > 0
                ? "Rejected lines are skipped; fix them in the file and import again if needed."
                : "Every row is valid."}
            </p>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={busy || importable === 0}
              className={buttonClass("primary")}
            >
              {busy ? "Importing…" : `Import ${importable} ${importable === 1 ? "row" : "rows"}`}
            </button>
          </div>
        </section>
      ) : null}

      {result ? (
        <section className="space-y-3 rounded-lg border border-success-bg bg-success-bg p-4 text-sm text-success">
          <h2 className="text-base font-semibold">Import finished</h2>
          <p>
            {result.counts.added} added, {result.counts.updated} updated, {result.counts.unchanged}{" "}
            unchanged, {result.counts.rejected} rejected.
          </p>
          {result.rejected.data.length > 0 ? (
            <ul className="list-inside list-disc">
              {result.rejected.data.map((row) => (
                <li key={`${row.line}-${row.email}`}>
                  Line {row.line} ({row.email}): {row.error.message}
                </li>
              ))}
            </ul>
          ) : null}
          <Link to="/admin/directory/people" className={buttonClass("secondary")}>
            See the people
          </Link>
        </section>
      ) : null}
    </div>
  );
}
