import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiRequest } from "./client";
import {
  assignAuthority,
  confirmImport,
  createDesignation,
  createPerson,
  createPersonAccount,
  createUnit,
  deactivatePerson,
  fetchImportTemplate,
  inUseDetails,
  listAuthorities,
  listDesignations,
  listPeople,
  listUnits,
  needsScopeConfirmation,
  previewImport,
  reactivatePerson,
  resetPersonAccount,
  revokeAuthority,
  updateDesignation,
  updatePerson,
  updateUnit,
} from "./directoryAdmin";

vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  apiRequest: vi.fn(),
}));
const request = vi.mocked(apiRequest);

beforeEach(() => request.mockReset());

describe("directory admin API", () => {
  it("lists units of one kind and unwraps the data", async () => {
    request.mockResolvedValueOnce({ data: [{ id: 1, name: "IICT" }] });
    await expect(listUnits({ kind: "Department", isActive: true, q: "" })).resolves.toHaveLength(1);
    expect(request.mock.calls[0]).toEqual([
      "/directory/units",
      { query: { kind: "Department", isActive: true, q: undefined } },
    ]);
  });

  it("creates and updates a unit", async () => {
    await createUnit({ kind: "Office", name: "Registrar Office", shortCode: "REG" });
    await updateUnit(7, { shortCode: null, isActive: false });
    expect(request.mock.calls[0]).toEqual([
      "/directory/units",
      { method: "POST", body: { kind: "Office", name: "Registrar Office", shortCode: "REG" } },
    ]);
    expect(request.mock.calls[1]).toEqual([
      "/directory/units/7",
      { method: "PATCH", body: { shortCode: null, isActive: false } },
    ]);
  });

  it("lists, creates and updates designations", async () => {
    request.mockResolvedValueOnce({ data: [] });
    await listDesignations({ isActive: false });
    await createDesignation("Professor");
    await updateDesignation(3, { name: "Lecturer" });
    expect(request.mock.calls[0]).toEqual([
      "/directory/designations",
      { query: { isActive: false, q: undefined } },
    ]);
    expect(request.mock.calls[1]).toEqual([
      "/directory/designations",
      { method: "POST", body: { name: "Professor" } },
    ]);
    expect(request.mock.calls[2]).toEqual([
      "/directory/designations/3",
      { method: "PATCH", body: { name: "Lecturer" } },
    ]);
  });
});

describe("people API", () => {
  it("lists a page of people, leaving out an empty search", async () => {
    await listPeople({
      page: 2,
      pageSize: 20,
      q: "",
      profile: "Teacher",
      unitId: 4,
      isActive: true,
    });
    expect(request.mock.calls[0]).toEqual([
      "/directory/people",
      {
        query: {
          page: 2,
          pageSize: 20,
          q: undefined,
          profile: "Teacher",
          unitId: 4,
          isActive: true,
        },
      },
    ]);
  });

  it("adds and edits a person", async () => {
    await createPerson({
      email: "a@sust.edu",
      fullName: "Ada",
      profile: "Teacher",
      departmentId: 1,
    });
    await updatePerson("P1", { mobile: null });
    expect(request.mock.calls[0]).toEqual([
      "/directory/people",
      {
        method: "POST",
        body: { email: "a@sust.edu", fullName: "Ada", profile: "Teacher", departmentId: 1 },
      },
    ]);
    expect(request.mock.calls[1]).toEqual([
      "/directory/people/P1",
      { method: "PATCH", body: { mobile: null } },
    ]);
  });

  it("asks what deactivating would end, and deactivates only when confirmed", async () => {
    await deactivatePerson("P1");
    await deactivatePerson("P1", true);
    expect(request.mock.calls[0]).toEqual([
      "/directory/people/P1/deactivate",
      { method: "POST", body: {} },
    ]);
    expect(request.mock.calls[1]).toEqual([
      "/directory/people/P1/deactivate",
      { method: "POST", body: { confirm: true } },
    ]);
  });

  it("reactivates, resets the account and creates an account", async () => {
    await reactivatePerson("P1");
    await resetPersonAccount("P1", { fullName: "New Holder" });
    await createPersonAccount("P1", "first-password");
    expect(request.mock.calls[0]).toEqual(["/directory/people/P1/reactivate", { method: "POST" }]);
    expect(request.mock.calls[1]).toEqual([
      "/directory/people/P1/reset-account",
      { method: "POST", body: { fullName: "New Holder" } },
    ]);
    expect(request.mock.calls[2]).toEqual([
      "/directory/people/P1/account",
      { method: "POST", body: { password: "first-password" } },
    ]);
  });
});

describe("inUseDetails", () => {
  const details = {
    people: { total: 2, items: [{ id: "P1", fullName: "Ada" }] },
    authorities: { total: 0, items: [] },
  };

  it("returns the usage the server reports with DIRECTORY_ITEM_IN_USE", () => {
    const error = new ApiError({
      status: 409,
      code: "DIRECTORY_ITEM_IN_USE",
      message: "x",
      details,
    });
    expect(inUseDetails(error)).toEqual(details);
  });

  it("is null for any other error", () => {
    expect(
      inUseDetails(new ApiError({ status: 409, code: "CONFLICT", message: "x", details })),
    ).toBeNull();
    expect(inUseDetails(new Error("x"))).toBeNull();
    expect(
      inUseDetails(new ApiError({ status: 409, code: "DIRECTORY_ITEM_IN_USE", message: "x" })),
    ).toBeNull();
  });

  it("sends the CSV as a multipart file, then confirms the stored batch", async () => {
    request.mockResolvedValueOnce({ batchId: "b1" }).mockResolvedValueOnce({ batchId: "b1" });
    const file = new File(["email\n"], "people.csv", { type: "text/csv" });
    await previewImport(file);
    const [path, options] = request.mock.calls[0]!;
    expect(path).toBe("/directory/import/preview");
    expect(options).toMatchObject({ method: "POST" });
    expect((options!.body as FormData).get("file")).toBe(file);

    await confirmImport("b1");
    expect(request.mock.calls[1]).toEqual(["/directory/import/b1/confirm", { method: "POST" }]);
  });

  it("downloads the CSV template as a blob", async () => {
    request.mockResolvedValueOnce(new Blob(["x"]));
    await fetchImportTemplate();
    expect(request.mock.calls[0]).toEqual(["/directory/template.csv", { responseType: "blob" }]);
  });

  it("lists, assigns and revokes approval authorities", async () => {
    await listAuthorities({ isActive: true, unitId: 3, page: 2 });
    expect(request.mock.calls[0]).toEqual([
      "/directory/authorities",
      { query: { isActive: true, unitId: 3, page: 2 } },
    ]);

    await assignAuthority({ personId: "p1", unitId: 3, confirmScope: true });
    expect(request.mock.calls[1]).toEqual([
      "/directory/authorities",
      { method: "POST", body: { personId: "p1", unitId: 3, confirmScope: true } },
    ]);

    await revokeAuthority("a1");
    expect(request.mock.calls[2]).toEqual(["/directory/authorities/a1/revoke", { method: "POST" }]);
  });

  it("recognises the scope confirmation answer and nothing else", () => {
    const scope = new ApiError({ status: 409, code: "SCOPE_CONFIRMATION_REQUIRED", message: "m" });
    const other = new ApiError({ status: 409, code: "CONFLICT", message: "m" });
    expect(needsScopeConfirmation(scope)).toBe(true);
    expect(needsScopeConfirmation(other)).toBe(false);
    expect(needsScopeConfirmation(new Error("x"))).toBe(false);
  });
});
