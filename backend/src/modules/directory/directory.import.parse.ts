import { parse, CsvError } from "csv-parse/sync";
import { DIRECTORY_IMPORT_MAX_ROWS } from "../../config/constants.js";
import {
  IMPORT_COLUMNS,
  IMPORT_REQUIRED_COLUMNS,
  normaliseColumn,
} from "../../domain/directoryImport.js";
import { AppError, validation } from "../../errors/AppError.js";

// Reads the uploaded CSV into rows of text. Only the shape is checked here (columns, size, UTF-8);
// what a row means is decided by `directory.import.service.ts`, with the same rules as manual entry.

export interface ImportRow {
  /** Line of the file the row ends on (the header is line 1). */
  line: number;
  email: string;
  fullName: string;
  profile: string;
  mobile: string;
  department: string;
  office: string;
  designation: string;
  registrationNumber: string;
}

/** What browsers send for a `.csv` file; Windows often says `application/vnd.ms-excel`. */
const CSV_TYPES = new Set([
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "text/plain",
  "application/octet-stream",
]);

const fileProblem = (message: string) => validation([{ path: "file", message }]);

const readingProblem = (error: CsvError): AppError =>
  fileProblem(
    error.code === "CSV_RECORD_INCONSISTENT_COLUMNS" ||
      error.code === "CSV_RECORD_INCONSISTENT_FIELDS_LENGTH"
      ? `Line ${error.lines}: the row has a different number of columns than the header.`
      : `The file is not a valid CSV (near line ${error.lines}).`,
  );

export function parseImportFile(
  file: { buffer: Buffer; mimetype: string } | undefined,
): ImportRow[] {
  if (!file) throw fileProblem('Attach the CSV file in the "file" field.');
  const type = file.mimetype.toLowerCase().split(";")[0]!.trim();
  if (!CSV_TYPES.has(type)) {
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Upload a CSV file (text/csv).");
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
  } catch {
    throw fileProblem("The file must be UTF-8 text.");
  }

  let header: string[] | undefined;
  let records: Array<{ record: Record<string, string>; info: { lines: number } }>;
  try {
    records = parse(text, {
      bom: true,
      columns: (names: string[]) => (header = names.map(normaliseColumn)),
      skip_empty_lines: true,
      trim: true,
      info: true,
    });
  } catch (error) {
    if (error instanceof CsvError) throw readingProblem(error);
    throw error;
  }

  if (!header) throw fileProblem("The file is empty.");
  const known = new Set<string>(IMPORT_COLUMNS);
  const unknown = header.filter((name) => !known.has(name));
  if (unknown.length > 0) throw fileProblem(`Unknown column: ${unknown.join(", ")}.`);
  if (new Set(header).size !== header.length) throw fileProblem("A column appears twice.");
  const missing = IMPORT_REQUIRED_COLUMNS.filter((name) => !header!.includes(name));
  if (missing.length > 0) throw fileProblem(`Missing column: ${missing.join(", ")}.`);
  if (records.length === 0) throw fileProblem("The file has no rows.");
  if (records.length > DIRECTORY_IMPORT_MAX_ROWS) {
    throw new AppError(
      413,
      "PAYLOAD_TOO_LARGE",
      `The file has more than ${DIRECTORY_IMPORT_MAX_ROWS} rows. Split it and import in parts.`,
    );
  }

  return records.map(({ record, info }) => ({
    line: info.lines,
    email: record.email ?? "",
    fullName: record.full_name ?? "",
    profile: record.profile ?? "",
    mobile: record.mobile ?? "",
    department: record.department ?? "",
    office: record.office ?? "",
    designation: record.designation ?? "",
    registrationNumber: record.registration_number ?? "",
  }));
}
