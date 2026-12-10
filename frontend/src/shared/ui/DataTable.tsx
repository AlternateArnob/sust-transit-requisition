import { CircleAlert, Inbox } from "lucide-react";
import type { ReactNode } from "react";

import { errorMessage } from "@/shared/api/client";

import { TABLE_CARD_CLASS, TABLE_HEAD_CLASS } from "./formStyles";
import Spinner from "./Spinner";

export interface Column<T> {
  header: string;
  align?: "left" | "right";
  /** Extra classes for this column's cells (e.g. "font-medium text-text"). */
  className?: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: ReadonlyArray<Column<T>>;
  rows: ReadonlyArray<T>;
  rowKey: (row: T) => string;
  emptyTitle: string;
  emptyDescription?: string;
  /** While true the body shows a spinner instead of rows or the empty message. */
  isLoading?: boolean;
  /** A failed load: the body shows the error instead of "nothing here". */
  error?: unknown;
  /** Alternate row shading for long lists. */
  striped?: boolean;
}

/**
 * Standard table: white card, light header row with small uppercase column labels, thin row
 * rules — the same quiet look as the form and the printed slips. Loading, failure and empty states
 * are part of the table, so no page shows "No vehicles found" while a request is failing.
 */
export default function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyTitle,
  emptyDescription,
  isLoading = false,
  error,
  striped = false,
}: DataTableProps<T>) {
  const alignClass = (column: Column<T>) => (column.align === "right" ? "text-right" : "");

  function statusRow(content: ReactNode) {
    return (
      <tr>
        <td colSpan={columns.length} className="px-4 py-12 text-center">
          {content}
        </td>
      </tr>
    );
  }

  let body: ReactNode;
  if (isLoading) {
    body = statusRow(<Spinner />);
  } else if (error) {
    body = statusRow(
      <p role="alert" className="inline-flex items-center gap-2 text-sm text-error">
        <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
        {errorMessage(error)}
      </p>,
    );
  } else if (rows.length === 0) {
    body = statusRow(
      <>
        <Inbox aria-hidden="true" className="mx-auto mb-2 h-8 w-8 text-text-muted/60" />
        <p className="font-medium text-text">{emptyTitle}</p>
        {emptyDescription ? (
          <p className="mt-1 text-sm text-text-muted">{emptyDescription}</p>
        ) : null}
      </>,
    );
  } else {
    body = rows.map((row) => (
      <tr
        key={rowKey(row)}
        className={`border-t border-border first:border-t-0 hover:bg-surface/60 ${
          striped ? "even:bg-surface" : ""
        }`}
      >
        {columns.map((column) => (
          <td
            key={column.header}
            className={`px-4 py-3 text-text ${alignClass(column)} ${column.className ?? ""}`}
          >
            {column.render(row)}
          </td>
        ))}
      </tr>
    ));
  }

  return (
    <div className={TABLE_CARD_CLASS}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className={TABLE_HEAD_CLASS}>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.header}
                  scope="col"
                  className={`px-4 py-3 font-semibold ${alignClass(column)}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
    </div>
  );
}
