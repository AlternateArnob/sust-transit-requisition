import type { ApplicantProfile } from "../config/constants.js";

// CSV import of the university directory (Requirements v3 §2.1, §2.2). Pure: no database, no clock.

/** The header of the template, in order. Other column orders are accepted when importing. */
export const IMPORT_COLUMNS = [
  "email",
  "full_name",
  "profile",
  "mobile",
  "department",
  "office",
  "designation",
  "registration_number",
] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

export const IMPORT_REQUIRED_COLUMNS: readonly ImportColumn[] = ["email", "full_name", "profile"];

/** Two fictional rows. Real records are never put in the repository. */
export const IMPORT_TEMPLATE_CSV =
  [
    IMPORT_COLUMNS.join(","),
    "jane.student@student.sust.edu,Jane Student,Student,,CSE,,,2020331001",
    "john.teacher@sust.edu,John Teacher,Teacher,,CSE,,Lecturer,",
  ].join("\r\n") + "\r\n";

/** `Full Name` and `full-name` both read as `full_name`. */
export const normaliseColumn = (header: string): string =>
  header
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

/** Letter case and extra spaces do not matter when names are matched. */
export const matchKey = (value: string): string =>
  value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

/** `Staff/Officer` is how an officer is shown to people; the stored value stays `Officer`. */
export function parseImportProfile(value: string): ApplicantProfile | null {
  switch (matchKey(value).replace(/\s*\/\s*/g, "/")) {
    case "student":
      return "Student";
    case "teacher":
      return "Teacher";
    case "officer":
    case "staff/officer":
      return "Officer";
    default:
      return null;
  }
}

export interface MatchableUnit {
  id: number;
  name: string;
  shortCode: string | null;
}

/** A unit whose name matches, else one whose short code matches; `null` when neither does. */
export function matchUnit<T extends MatchableUnit>(value: string, units: readonly T[]): T | null {
  const key = matchKey(value);
  if (key === "") return null;
  return (
    units.find((unit) => matchKey(unit.name) === key) ??
    units.find((unit) => unit.shortCode !== null && matchKey(unit.shortCode) === key) ??
    null
  );
}

/** What a person looks like on screen: names instead of ids, `null` when empty. */
export interface ImportDisplay {
  fullName: string;
  profile: ApplicantProfile;
  department: string | null;
  office: string | null;
  designation: string | null;
  registrationNumber: string | null;
  mobile: string | null;
}

export interface FieldChange {
  field: keyof ImportDisplay;
  from: string | null;
  to: string | null;
}

const DISPLAY_FIELDS: ReadonlyArray<keyof ImportDisplay> = [
  "fullName",
  "profile",
  "department",
  "office",
  "designation",
  "registrationNumber",
  "mobile",
];

/** The fields an import would change. An empty mobile in the file keeps the stored one. */
export function diffImport(current: ImportDisplay, next: ImportDisplay): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of DISPLAY_FIELDS) {
    if (field === "mobile" && next.mobile === null) continue;
    if (current[field] !== next[field]) {
      changes.push({ field, from: current[field], to: next[field] });
    }
  }
  return changes;
}

/** Changing these for somebody who holds an authority may leave the authority without a base. */
export const AUTHORITY_SENSITIVE_FIELDS: ReadonlyArray<keyof ImportDisplay> = [
  "profile",
  "department",
  "office",
];

export const touchesAuthority = (changes: readonly FieldChange[]): boolean =>
  changes.some((change) => AUTHORITY_SENSITIVE_FIELDS.includes(change.field));
