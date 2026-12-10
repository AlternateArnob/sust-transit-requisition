/**
 * Every page URL in one place. Links, redirects and the router read these, so renaming a route is a
 * one-line change. API endpoints live in `shared/api`, not here.
 */
export const PATHS = {
  home: "/",
  login: "/login",
  register: "/register",
  otp: "/otp",
  profileSetup: "/profile-setup",

  // Applicant side (Applicants, and Department / Office Heads applying for themselves)
  dashboard: "/dashboard",
  notifications: "/notifications",
  apply: "/apply",
  myRequisitions: "/my-requisitions",
  myMileage: "/my-mileage",

  // The /admin shell (staff and heads)
  admin: "/admin",
  adminProfile: "/admin/profile",
  adminNotifications: "/admin/notifications",
  vehicles: "/admin/vehicle",
  drivers: "/admin/driver",
  transportSchedule: "/admin/transport-schedule",
  scheduleLookup: "/admin/schedule",
  requisitions: "/admin/requisitions",
  mileage: "/admin/mileage",
  users: "/admin/users",
  people: "/admin/directory/people",
  importPeople: "/admin/directory/import",
  authorities: "/admin/directory/authorities",
  departments: "/admin/directory/departments",
  offices: "/admin/directory/offices",
  designations: "/admin/directory/designations",
  recommender: "/admin/recommender",
  recommenderHistory: "/admin/recommender/history",
} as const;

/** Page URLs that carry an id. */
export const pathTo = {
  recommenderRequisition: (id: string) => `${PATHS.recommender}/${encodeURIComponent(id)}`,
  openMyRequisition: (id: string) => `${PATHS.myRequisitions}?open=${encodeURIComponent(id)}`,
  resubmitRequisition: (id: string) => `${PATHS.apply}?resubmit=${encodeURIComponent(id)}`,
  continueDraft: (id: string) => `${PATHS.apply}?draft=${encodeURIComponent(id)}`,
  editPerson: (id: string) => `${PATHS.people}?edit=${encodeURIComponent(id)}`,
};

/** A path relative to its parent route, for nested route definitions ("/admin/users" → "users"). */
export function childPath(path: string, parent: string = PATHS.admin): string {
  return path.startsWith(`${parent}/`) ? path.slice(parent.length + 1) : path;
}
