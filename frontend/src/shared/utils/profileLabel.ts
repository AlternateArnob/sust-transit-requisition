import type { ApplicantProfile } from "@/types/user";

/** How an applicant type is named on screen. The stored and sent value stays `Officer`. */
export function profileLabel(profile: ApplicantProfile): string {
  return profile === "Officer" ? "Staff/Officer" : profile;
}
