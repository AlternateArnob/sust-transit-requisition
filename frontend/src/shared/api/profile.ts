import { apiRequest } from "./client";
import type { MeResponse } from "./types";

// `/me/*` (Part 1 §12.3): the signed-in user's own profile, signature and password.

/**
 * What a person may set about themselves. For an applicant, name, applicant type, department,
 * office, designation and registration number come from the university records and the server
 * refuses them: only `mobile` and the first `password` are sent. `fullName` is for the Transport
 * Office and Super Admin accounts, which have no directory record.
 */
export interface ProfileInput {
  fullName?: string;
  mobile: string;
  /** Only while the account has no password yet (first completion); afterwards use `changePassword`. */
  password?: string;
}

export const saveProfile = (input: ProfileInput): Promise<MeResponse> =>
  apiRequest<MeResponse>("/me/profile", { method: "PUT", body: input });

/** PNG or JPEG. For an applicant this must happen before the first `saveProfile`. */
export function uploadSignature(file: File): Promise<{ hasSignature: true; signatureUrl: string }> {
  const form = new FormData();
  form.append("file", file);
  return apiRequest("/me/signature", { method: "POST", body: form });
}

export const changePassword = (currentPassword: string, newPassword: string): Promise<void> =>
  apiRequest<void>("/me/password", { method: "PUT", body: { currentPassword, newPassword } });
