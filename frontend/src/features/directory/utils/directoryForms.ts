import { pathTo } from "@/app/paths";
import type { DirectoryUnit, InUseDetails, UpdateUnitInput } from "@/shared/api/directoryAdmin";

/** The server accepts 2 to 20 letters or digits and stores them in capitals. Empty means none. */
export function shortCodeProblem(value: string): string | null {
  const code = value.trim();
  if (code === "" || /^[A-Za-z0-9]{2,20}$/.test(code)) return null;
  return "Use 2 to 20 letters or digits.";
}

export interface UnitFormValues {
  name: string;
  shortCode: string;
  school: string;
}

/**
 * What changed between a department or office and the form, ready to send. Emptying the short
 * code or the school removes it (sent as `null`). An empty object means there is nothing to save.
 */
export function buildUnitPatch(unit: DirectoryUnit, values: UnitFormValues): UpdateUnitInput {
  const patch: UpdateUnitInput = {};
  const name = values.name.trim();
  if (name !== unit.name) patch.name = name;
  const shortCode = values.shortCode.trim().toUpperCase();
  if (shortCode !== (unit.shortCode ?? "")) patch.shortCode = shortCode === "" ? null : shortCode;
  const school = values.school.trim();
  if (school !== (unit.school ?? "")) patch.school = school === "" ? null : school;
  return patch;
}

/** Renaming rewrites every account, person and requisition that carries the old name. */
export const isRename = (unit: DirectoryUnit, name: string): boolean =>
  name.trim() !== "" && name.trim() !== unit.name;

const SAMPLE_SHOWN = 5;

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

function nameList(names: string[], total: number): string {
  const shown = names.slice(0, SAMPLE_SHOWN).join(", ");
  const more = total - Math.min(names.length, SAMPLE_SHOWN);
  return more > 0 ? `${shown} and ${more} more` : shown;
}

/**
 * The lines that explain why something cannot be switched off: the active people and authorities
 * that still use it, by name (the server sends up to fifty).
 */
export function describeInUse(details: InUseDetails): string[] {
  const lines: string[] = [];
  if (details.people.total > 0) {
    lines.push(
      `${plural(details.people.total, "active person", "active people")} ` +
        `(${nameList(
          details.people.items.map((person) => person.fullName),
          details.people.total,
        )})`,
    );
  }
  if (details.authorities.total > 0) {
    lines.push(
      `${plural(details.authorities.total, "active authority", "active authorities")} ` +
        `(${nameList(
          details.authorities.items.map((authority) => authority.personName),
          details.authorities.total,
        )})`,
    );
  }
  return lines;
}

/** Where a person's edit form opens: the People page, straight on that person. */
export const personEditPath = (personId: string): string => pathTo.editPerson(personId);

/** The other things that keep a department or office from being deleted, apart from its people. */
export function describeDeleteExtras(details: InUseDetails): string[] {
  const lines: string[] = [];
  if (details.authorities.total > 0) {
    lines.push(
      `${plural(details.authorities.total, "approval authority", "approval authorities")} ` +
        `(${nameList(
          details.authorities.items.map((authority) => authority.personName),
          details.authorities.total,
        )}); see the Authorities page`,
    );
  }
  if ((details.requisitions?.total ?? 0) > 0) {
    lines.push(plural(details.requisitions!.total, "requisition", "requisitions"));
  }
  return lines;
}
