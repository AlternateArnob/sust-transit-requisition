import type { AuthorityType, DirectoryPerson, UnitKind } from "@/shared/api/directoryAdmin";

/** The authority the server gives for a unit: a Department Head for a department, an Office Head for an office. */
export const authorityTypeOf = (kind: UnitKind): AuthorityType =>
  kind === "Department" ? "DepartmentHead" : "OfficeHead";

export const authorityLabel = (type: AuthorityType): string =>
  type === "DepartmentHead" ? "Department Head" : "Office Head";

/** The unit a person is filed under: their department, or their office when they have none. */
export function ownUnitId(person: DirectoryPerson): number | undefined {
  return person.department?.id ?? person.office?.id;
}

/**
 * True when assigning `unitId` to `person` goes outside their own department or office. The server
 * refuses that until it is confirmed, so the form can warn first and send `confirmScope` only after
 * the Super Admin agrees.
 */
export const isOutsideOwnUnit = (person: DirectoryPerson, unitId: number): boolean =>
  ownUnitId(person) !== unitId;
