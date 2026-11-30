import type { ApiUser } from "@/shared/api/types";
import type { OnboardingStep, SessionUser } from "@/types";

/** The API user as the app's `SessionUser`. The server decides every field; nothing is computed here. */
export function toSessionUser(user: ApiUser, nextStep?: OnboardingStep): SessionUser {
  return { ...user, ...(nextStep ? { nextStep } : {}) };
}
