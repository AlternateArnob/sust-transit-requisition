import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { createDirectoryPerson, createUnit, createUser } from "./factories.js";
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

/** The department or office with this name (any letter case), created when the test needs it. */
async function ensureUnit(kind: "Department" | "Office", name: string): Promise<Row> {
  const existing = await db("directory_units")
    .where({ kind })
    .whereRaw("LOWER(TRIM(name)) = ?", [name.trim().toLowerCase()])
    .first();
  return existing ?? createUnit({ kind, name });
}

/**
 * A Department Head: an account linked to a directory person who holds an active authority on the
 * department (or office) named in `scope` (Directory D6). `createHead({})` is a head with no
 * authority, i.e. one who may act on nothing. Overrides go to the account; its `full_name` (a
 * default is given) also goes to the person, because a linked account takes its name from the
 * directory.
 */
export async function createHead(
  scope: { department?: string; office?: string },
  overrides: Row = {},
): Promise<Row> {
  const base = {
    role: "DepartmentHead",
    is_verified: 1,
    full_name: `Head Person ${++n}`,
    ...overrides,
  };
  if (!scope.department && !scope.office) {
    return createUser({ email: `head${++n}-${randomUUID().slice(0, 6)}@sust.edu`, ...base });
  }

  const department = scope.department ? await ensureUnit("Department", scope.department) : null;
  const office = scope.office ? await ensureUnit("Office", scope.office) : null;
  const person = office
    ? await createDirectoryPerson({
        profile: "Officer",
        office_id: office.id,
        full_name: base.full_name,
      })
    : await createDirectoryPerson({ department_id: department!.id, full_name: base.full_name });
  const user = await createUser({ email: person.email, directory_person_id: person.id, ...base });
  for (const unit of [department, office]) {
    if (!unit) continue;
    await db("approval_authorities").insert({
      id: randomUUID(),
      person_id: person.id,
      authority_type: unit.kind === "Office" ? "OfficeHead" : "DepartmentHead",
      unit_id: unit.id,
    });
  }
  return user;
}

/**
 * Turns an existing (onboarded) account into a Department Head of `scope`: links it to a directory
 * person that mirrors its identity and gives that person the authority (Directory D6).
 */
export async function makeHead(
  user: Row,
  scope: { department?: string; office?: string },
): Promise<Row> {
  const unit = scope.office
    ? await ensureUnit("Office", scope.office)
    : await ensureUnit("Department", scope.department!);
  const isOffice = unit.kind === "Office";
  const home = isOffice
    ? await ensureUnit("Office", String(user.office ?? OFFICE))
    : await ensureUnit("Department", String(user.department ?? DEPARTMENT));
  const person = await createDirectoryPerson({
    email: user.email,
    full_name: user.full_name,
    profile: isOffice ? "Officer" : "Teacher",
    department_id: isOffice ? null : home.id,
    office_id: isOffice ? home.id : null,
  });
  await db("users")
    .where({ id: user.id })
    .update({ directory_person_id: person.id, role: "DepartmentHead" });
  await db("approval_authorities").insert({
    id: randomUUID(),
    person_id: person.id,
    authority_type: isOffice ? "OfficeHead" : "DepartmentHead",
    unit_id: unit.id,
  });
  return { ...user, directory_person_id: person.id, role: "DepartmentHead" };
}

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
