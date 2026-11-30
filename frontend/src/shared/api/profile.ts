import { apiRequest } from "./client";
import type { ApiUser, MeResponse } from "./types";

// `/me/*` (Part 1 §12.3): the signed-in user's own profile, signature and password.

export interface ProfileInput {
  applicantProfile?: NonNullable<ApiUser["applicantProfile"]>;
  fullName: string;
  mobile: string;
  department?: string;
  office?: string;
  designation?: string;
  studentRegNumber?: string;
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
