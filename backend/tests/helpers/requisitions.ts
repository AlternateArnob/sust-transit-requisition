import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { createUser } from "./factories.js";
import { createFileRow } from "./session.js";

type Row = Record<string, unknown>;

/** A trip date that is always in the future, and one that is always in the past. */
export const FUTURE_DATE = "2031-03-04";
export const PAST_DATE = "2020-01-01";

export const DEPARTMENT = "Computer Science and Engineering";
export const OFFICE = "Registrar Office";

let n = 0;

/**
 * A verified, fully onboarded user (profile + signature), ready to submit requisitions.
 * `profile` decides which affiliation fields are set (Part 1 §12.3).
 */
export async function createOnboardedUser(
  profile: "Teacher" | "Student" | "Officer" = "Teacher",
  overrides: Row = {},
): Promise<Row> {
  const affiliation: Row =
    profile === "Student"
      ? { department: DEPARTMENT, student_reg_number: "2020331001" }
      : profile === "Teacher"
        ? { department: DEPARTMENT, designation: "Professor" }
        : { office: OFFICE, designation: "Assistant Registrar" };
  const user = await createUser({
    email: `${profile.toLowerCase()}${++n}@sust.edu`,
    is_verified: 1,
    password_hash: "not-a-real-hash",
    applicant_profile: profile,
    full_name: `${profile} Person ${n}`,
    mobile: "01711111111",
    ...affiliation,
    ...overrides,
  });
  const file = await createFileRow(user.id);
  await db("users").where({ id: user.id }).update({ signature_file_id: file.id });
  return { ...user, signature_file_id: file.id };
}

/** An active Department Head whose scope is `department` (or `office`, if given). */
export const createHead = (scope: { department?: string; office?: string }, overrides: Row = {}) =>
  createUser({
    email: `head${++n}-${randomUUID().slice(0, 6)}@sust.edu`,
    role: "DepartmentHead",
    is_verified: 1,
    head_of_department: scope.department ?? null,
    head_of_office: scope.office ?? null,
    ...overrides,
  });

export const createStaff = (role: string, overrides: Row = {}) =>
  createUser({
    email: `${role.toLowerCase()}${++n}@sust.edu`,
    role,
    is_verified: 1,
    ...overrides,
  });

/** A valid trip for a Personal requisition. */
export const personalTrip = (overrides: Row = {}): Row => ({
  date: FUTURE_DATE,
  startTime: "09:00",
  endTime: "11:00",
  vehicleCategory: "Any",
  destination: "Zindabazar",
  ...overrides,
});

/** A valid trip for a Departmental/Official requisition. */
export const officialTrip = (overrides: Row = {}): Row => ({
  date: FUTURE_DATE,
  startTime: "09:00",
  endTime: "11:00",
  vehicleCategory: "Microbus",
  routeText: "Campus -> Ambarkhana -> Campus",
  ...overrides,
});

/** A complete, valid `POST /requisitions` body in submit mode. */
export const submitBody = (overrides: Row = {}): Row => ({
  mode: "submit",
  requisitionType: "Personal",
  purpose: "Visit the bank",
  declarationConfirmed: true,
  trips: [personalTrip()],
  ...overrides,
});

export const draftBody = (overrides: Row = {}): Row => ({
  mode: "draft",
  requisitionType: "Personal",
  trips: [],
  ...overrides,
});
