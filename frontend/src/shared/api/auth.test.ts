import { beforeEach, describe, expect, it, vi } from "vitest";

import { login } from "./auth";
import { apiRequest } from "./client";

vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  apiRequest: vi.fn(),
}));
const request = vi.mocked(apiRequest);

beforeEach(() => request.mockReset());

describe("login", () => {
  it("returns the session when the server opens one", async () => {
    request.mockResolvedValueOnce({ accessToken: "A", user: { id: "U1" } });
    expect(await login("a@sust.edu", "pw")).toMatchObject({ kind: "session" });
  });

  it("returns the onboarding token for an account still on the password a Super Admin typed", async () => {
    request.mockResolvedValueOnce({
      nextStep: "profile-setup",
      onboardingToken: "T",
      user: { id: "U1" },
    });
    expect(await login("a@sust.edu", "typed-by-admin")).toEqual({
      kind: "onboarding",
      onboardingToken: "T",
    });
  });

  it("asks for the email code when the account is not verified", async () => {
    request.mockResolvedValueOnce({ nextStep: "otp", email: "a@sust.edu" });
    expect(await login("a@sust.edu", "pw")).toMatchObject({ kind: "otp-required" });
  });
});
