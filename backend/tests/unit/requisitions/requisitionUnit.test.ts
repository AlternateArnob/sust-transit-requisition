import { describe, expect, it } from "vitest";
import { IDEMPOTENCY_KEY_MAX_LENGTH } from "../../../src/config/constants.js";
import { currentApplicationYear } from "../../../src/modules/requisitions/applicationNumber.js";
import { hashRequest, parseIdempotencyKey } from "../../../src/modules/requisitions/idempotency.js";
import {
  createRequisitionBody,
  requisitionIdParams,
  updateDraftBody,
} from "../../../src/modules/requisitions/requisition.schemas.js";
import {
  DECLARATION_MESSAGE,
  HOLD_LIMIT_MESSAGE,
  prepareDraft,
  prepareSubmission,
} from "../../../src/modules/requisitions/requisition.validation.js";
import { AppError } from "../../../src/errors/AppError.js";

const TODAY = "2031-01-01";
const trip = (o: Record<string, unknown> = {}) => ({
  date: "2031-03-04",
  startTime: "09:00",
  endTime: "11:00",
  destination: "Zindabazar",
  ...o,
});
const parse = (o: Record<string, unknown>) =>
  createRequisitionBody.parse({
    mode: "submit",
    requisitionType: "Personal",
    purpose: "Bank",
    declarationConfirmed: true,
    trips: [trip()],
    ...o,
  });
const errorsOf = (fn: () => unknown): { path: string; message: string }[] => {
  try {
    fn();
  } catch (e) {
    return (e as AppError).details as { path: string; message: string }[];
  }
  return [];
};

describe("currentApplicationYear", () => {
  it("uses the Asia/Dhaka calendar, not UTC", () => {
    expect(currentApplicationYear(new Date("2030-12-31T17:59:59Z"))).toBe(2030);
    expect(currentApplicationYear(new Date("2030-12-31T18:00:00Z"))).toBe(2031);
  });
});

describe("Idempotency-Key", () => {
  it("passes through no header, trims, and accepts a UUID", () => {
    expect(parseIdempotencyKey(undefined)).toBeUndefined();
    expect(parseIdempotencyKey("  abc-123  ")).toBe("abc-123");
    expect(parseIdempotencyKey("3f2c8b9e-0a1d-4c5e-9b7a-1d2e3f4a5b6c")).toBeDefined();
  });

  it.each(["", "   ", "has space", "tab\tkey", "ключ", "x".repeat(IDEMPOTENCY_KEY_MAX_LENGTH + 1)])(
    "rejects %j",
    (value) => {
      expect(() => parseIdempotencyKey(value)).toThrow(AppError);
    },
  );

  it("accepts the maximum length", () => {
    expect(parseIdempotencyKey("x".repeat(IDEMPOTENCY_KEY_MAX_LENGTH))).toHaveLength(
      IDEMPOTENCY_KEY_MAX_LENGTH,
    );
  });

  it("hashes equal bodies equally and different bodies differently", () => {
    expect(hashRequest({ a: 1 })).toBe(hashRequest({ a: 1 }));
    expect(hashRequest({ a: 1 })).not.toBe(hashRequest({ a: 2 }));
    expect(hashRequest({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("request schemas", () => {
  it("applies defaults: no trips, vehicle category Any", () => {
    const body = createRequisitionBody.parse({ mode: "draft", requisitionType: "Personal" });
    expect(body.trips).toEqual([]);
    expect(
      createRequisitionBody.parse({ mode: "draft", requisitionType: "Club", trips: [{}] }).trips[0]!
        .vehicleCategory,
    ).toBe("Any");
  });

  it("is strict about unknown keys and values", () => {
    expect(
      createRequisitionBody.safeParse({
        mode: "draft",
        requisitionType: "Personal",
        status: "Approved",
      }).success,
    ).toBe(false);
    expect(
      createRequisitionBody.safeParse({ mode: "go", requisitionType: "Personal" }).success,
    ).toBe(false);
    expect(
      updateDraftBody.safeParse({ requisitionType: "Personal", requesterId: "x" }).success,
    ).toBe(false);
  });

  it("limits trips to 20", () => {
    const trips = Array.from({ length: 21 }, () => trip());
    expect(
      createRequisitionBody.safeParse({ mode: "draft", requisitionType: "Club", trips }).success,
    ).toBe(false);
  });

  it("checks the application number format", () => {
    for (const ok of ["TRS-2026-001", "TRS-2026-1000"]) {
      expect(requisitionIdParams.safeParse({ id: ok }).success).toBe(true);
    }
    for (const bad of ["TRS-26-001", "trs-2026-001", "TRS-2026-01", "1; DROP TABLE x"]) {
      expect(requisitionIdParams.safeParse({ id: bad }).success).toBe(false);
    }
  });
});

describe("prepareSubmission", () => {
  it("accepts a valid personal requisition and builds the route", () => {
    const prepared = prepareSubmission(parse({}), TODAY);
    expect(prepared.purpose).toBe("Bank");
    expect(prepared.trips).toHaveLength(1);
    expect(prepared.trips[0]).toMatchObject({
      date: "2031-03-04",
      stoppageSequence: ["Campus", "Zindabazar", "Campus"],
    });
  });

  it("allows today's date but not yesterday's", () => {
    expect(
      errorsOf(() => prepareSubmission(parse({ trips: [trip({ date: TODAY })] }), TODAY)),
    ).toEqual([]);
    const errs = errorsOf(() =>
      prepareSubmission(parse({ trips: [trip({ date: "2030-12-31" })] }), TODAY),
    );
    expect(errs.map((e) => e.path)).toEqual(["trips.0.date"]);
  });

  it("applies the 3-hour boundary exactly", () => {
    expect(
      errorsOf(() => prepareSubmission(parse({ trips: [trip({ endTime: "12:00" })] }), TODAY)),
    ).toEqual([]);
    const errs = errorsOf(() =>
      prepareSubmission(parse({ trips: [trip({ endTime: "12:01" })] }), TODAY),
    );
    expect(errs).toEqual([{ path: "trips.0.endTime", message: HOLD_LIMIT_MESSAGE }]);
  });

  it("collects every error at once", () => {
    const errs = errorsOf(() =>
      prepareSubmission(parse({ purpose: " ", declarationConfirmed: false, trips: [] }), TODAY),
    );
    expect(errs.map((e) => e.path).sort()).toEqual(["declarationConfirmed", "purpose", "trips"]);
    expect(errs.find((e) => e.path === "declarationConfirmed")!.message).toBe(DECLARATION_MESSAGE);
  });
});

describe("prepareDraft", () => {
  it("keeps only complete, sane trips", () => {
    const prepared = prepareDraft(
      createRequisitionBody.parse({
        mode: "draft",
        requisitionType: "Personal",
        purpose: " Bank ",
        trips: [trip(), { date: "2031-03-04" }, trip({ startTime: "15:00", endTime: "09:00" })],
      }),
    );
    expect(prepared.purpose).toBe("Bank");
    expect(prepared.trips).toHaveLength(1);
  });

  it("accepts nothing at all", () => {
    const prepared = prepareDraft(
      createRequisitionBody.parse({ mode: "draft", requisitionType: "Club" }),
    );
    expect(prepared.trips).toEqual([]);
    expect(prepared.purpose).toBe("");
  });
});
