import type {
  CreatePersonInput,
  DirectoryPerson,
  UpdatePersonInput,
} from "@/shared/api/directoryAdmin";
import { profileLabel } from "@/shared/utils/profileLabel";
import type { ApplicantProfile } from "@/types/user";

// The directory's rules for a person (Requirements v3 §6, §17), as the form needs them. The server
// checks every one again; these only keep the form from offering what it would refuse.

export const PROFILES: readonly ApplicantProfile[] = ["Student", "Teacher", "Officer"];

/** Which fields a profile has: a student a department and a number, a teacher a department and a
 * designation, a Staff/Officer an office and a designation. */
export function fieldsFor(profile: ApplicantProfile) {
  return {
    department: profile !== "Officer",
    office: profile === "Officer",
    designation: profile !== "Student",
    registrationNumber: profile === "Student",
  };
}

/** The one email domain each profile may use. */
export const emailDomainFor = (profile: ApplicantProfile): string =>
  profile === "Student" ? "student.sust.edu" : "sust.edu";

/** Form state: ids are the `value` of a select, so they are strings (empty means none). */
export interface PersonFormValues {
  email: string;
  fullName: string;
  profile: ApplicantProfile;
  departmentId: string;
  officeId: string;
  designationId: string;
  registrationNumber: string;
  mobile: string;
}

export const emptyPersonValues = (): PersonFormValues => ({
  email: "",
  fullName: "",
  profile: "Teacher",
  departmentId: "",
  officeId: "",
  designationId: "",
  registrationNumber: "",
  mobile: "",
});

export const personValues = (person: DirectoryPerson): PersonFormValues => ({
  email: person.email,
  fullName: person.fullName,
  profile: person.profile,
  departmentId: person.department ? String(person.department.id) : "",
  officeId: person.office ? String(person.office.id) : "",
  designationId: person.designation ? String(person.designation.id) : "",
  registrationNumber: person.registrationNumber ?? "",
  mobile: person.mobile ?? "",
});

const idOf = (value: string): number | null => (value === "" ? null : Number(value));

/** The first thing wrong with the form for its profile, or `null`. */
export function personFormProblem(values: PersonFormValues, creating: boolean): string | null {
  const fields = fieldsFor(values.profile);
  if (!values.fullName.trim()) return "Full name is required.";
  if (creating) {
    const email = values.email.trim().toLowerCase();
    if (!email.endsWith(`@${emailDomainFor(values.profile)}`) || email.startsWith("@")) {
      return `A ${profileLabel(values.profile)} email must end with @${emailDomainFor(values.profile)}.`;
    }
  }
  if (fields.department && !values.departmentId) return "Department is required.";
  if (fields.office && !values.officeId) return "Office is required.";
  if (fields.designation && !values.designationId) return "Designation is required.";
  if (fields.registrationNumber && !values.registrationNumber.trim()) {
    return "Registration number is required.";
  }
  return null;
}

/** What to send to add a person: only the fields their profile has. */
export function buildCreatePersonInput(values: PersonFormValues): CreatePersonInput {
  const fields = fieldsFor(values.profile);
  const mobile = values.mobile.trim();
  return {
    email: values.email.trim().toLowerCase(),
    fullName: values.fullName.trim(),
    profile: values.profile,
    ...(fields.department && values.departmentId
      ? { departmentId: Number(values.departmentId) }
      : {}),
    ...(fields.office && values.officeId ? { officeId: Number(values.officeId) } : {}),
    ...(fields.designation && values.designationId
      ? { designationId: Number(values.designationId) }
      : {}),
    ...(fields.registrationNumber && values.registrationNumber.trim()
      ? { registrationNumber: values.registrationNumber.trim() }
      : {}),
    ...(mobile ? { mobile } : {}),
  };
}

/**
 * What changed between a person and the form, ready to send. A field the profile does not have is
 * compared as empty, so changing the profile also clears what no longer applies (a teacher made
 * Staff/Officer loses the department). An empty object means there is nothing to save. The email is
 * not editable here.
 */
export function buildPersonPatch(
  person: DirectoryPerson,
  values: PersonFormValues,
): UpdatePersonInput {
  const fields = fieldsFor(values.profile);
  const patch: UpdatePersonInput = {};

  const fullName = values.fullName.trim();
  if (fullName !== person.fullName) patch.fullName = fullName;
  if (values.profile !== person.profile) patch.profile = values.profile;

  const department = fields.department ? idOf(values.departmentId) : null;
  if (department !== (person.department?.id ?? null)) patch.departmentId = department;
  const office = fields.office ? idOf(values.officeId) : null;
  if (office !== (person.office?.id ?? null)) patch.officeId = office;
  const designation = fields.designation ? idOf(values.designationId) : null;
  if (designation !== (person.designation?.id ?? null)) patch.designationId = designation;

  const registration = fields.registrationNumber ? values.registrationNumber.trim() : "";
  if (registration !== (person.registrationNumber ?? "")) {
    patch.registrationNumber = registration === "" ? null : registration;
  }
  const mobile = values.mobile.trim();
  if (mobile !== (person.mobile ?? "")) patch.mobile = mobile === "" ? null : mobile;
  return patch;
}

/** The department, or the office of a Staff/Officer, for the list. */
export const unitOf = (person: DirectoryPerson): string =>
  person.department?.name ?? person.office?.name ?? "—";
