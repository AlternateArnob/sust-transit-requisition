import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiRequest } from "./client";
import { activateUser, deactivateUser, deleteUser, updateUser } from "./users";

vi.mock("./client", () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);

beforeEach(() => request.mockReset());

describe("users API", () => {
  it("asks what deactivating would do without confirm", async () => {
    await deactivateUser("U1");
    expect(request.mock.calls[0]).toEqual(["/users/U1/deactivate", { method: "POST", body: {} }]);
  });

  it("deactivates only when confirmed", async () => {
    await deactivateUser("U1", true);
    expect(request.mock.calls[0]).toEqual([
      "/users/U1/deactivate",
      { method: "POST", body: { confirm: true } },
    ]);
  });

  it("activates with a bare POST", async () => {
    await activateUser("U1");
    expect(request.mock.calls[0]).toEqual(["/users/U1/activate", { method: "POST" }]);
  });

  it("deletes with the typed email in the body", async () => {
    await deleteUser("U1", "a@sust.edu");
    expect(request.mock.calls[0]).toEqual([
      "/users/U1",
      { method: "DELETE", body: { email: "a@sust.edu" } },
    ]);
  });

  it("patches only what it is given", async () => {
    await updateUser("U1", { mobile: "01711111111" });
    expect(request.mock.calls[0]).toEqual([
      "/users/U1",
      { method: "PATCH", body: { mobile: "01711111111" } },
    ]);
  });
});
