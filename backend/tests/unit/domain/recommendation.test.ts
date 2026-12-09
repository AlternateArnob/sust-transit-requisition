import { describe, expect, it } from "vitest";
import {
  APPLICANT_PROFILES,
  REQUISITION_TYPES,
  type ApplicantProfile,
} from "../../../src/config/constants.js";
import {
  SUST_EMAIL_DOMAINS,
  isSustEmail,
  requiresRecommendation,
  resolveSubmissionStatus,
  snapshotDepartment,
} from "../../../src/domain/recommendation.js";

describe("requiresRecommendation (Part 1 §11.3)", () => {
  const profiles: (ApplicantProfile | undefined | null)[] = [
    ...APPLICANT_PROFILES,
    undefined,
    null,
  ];

  for (const profile of profiles) {
    for (const type of REQUISITION_TYPES) {
      for (const isHead of [false, true, undefined] as const) {
        const expected = !isHead && type === "Departmental/Official" && Boolean(profile);
        it(`${profile ?? "no profile"} + ${type} + head of unit ${isHead ?? "unset"} -> ${expected}`, () => {
          expect(requiresRecommendation(profile, type, isHead)).toBe(expected);
        });
      }
    }
  }

  it("is only true for Departmental/Official requisitions by Students, Teachers and Officers", () => {
    for (const profile of APPLICANT_PROFILES) {
      expect(requiresRecommendation(profile, "Departmental/Official", false)).toBe(true);
      expect(requiresRecommendation(profile, "Personal", false)).toBe(false);
      expect(requiresRecommendation(profile, "Club", false)).toBe(false);
    }
  });

  it("is never true for the head of the unit (they are their own recommender)", () => {
    for (const profile of APPLICANT_PROFILES) {
      expect(requiresRecommendation(profile, "Departmental/Official", true)).toBe(false);
    }
  });
});

describe("resolveSubmissionStatus (§11.3 and §11.4)", () => {
  it("sends an Official requisition by a Student/Teacher/Officer to Pending Recommendation", () => {
    for (const profile of APPLICANT_PROFILES) {
      expect(
        resolveSubmissionStatus({
          profile,
          requisitionType: "Departmental/Official",
        }),
      ).toBe("Pending Recommendation");
    }
  });

  it("sends Personal and Club requisitions straight to the Transport Office", () => {
    expect(resolveSubmissionStatus({ profile: "Teacher", requisitionType: "Personal" })).toBe(
      "Pending on Transport Office",
    );
    expect(resolveSubmissionStatus({ profile: "Student", requisitionType: "Club" })).toBe(
      "Pending on Transport Office",
    );
  });

  it("sends a Department Head's own Official requisition straight to the Transport Office", () => {
    expect(
      resolveSubmissionStatus({
        profile: "Teacher",
        requisitionType: "Departmental/Official",
        isHeadOfUnit: true,
      }),
    ).toBe("Pending on Transport Office");
  });

  it("does not ask the head again when a recommender is already on record (resubmission)", () => {
    expect(
      resolveSubmissionStatus({
        profile: "Teacher",
        requisitionType: "Departmental/Official",
        hasRecommender: true,
      }),
    ).toBe("Pending on Transport Office");
  });
});

describe("isSustEmail", () => {
  it("lists the two accepted domains", () => {
    expect([...SUST_EMAIL_DOMAINS]).toEqual(["sust.edu", "student.sust.edu"]);
  });

  it.each([
    "teacher@sust.edu",
    "2020331001@student.sust.edu",
    "Teacher@SUST.EDU",
    "  teacher@sust.edu  ",
    "head@cse.sust.edu",
    "x@dept.student.sust.edu",
  ])("accepts %j", (email) => {
    expect(isSustEmail(email)).toBe(true);
  });

  it.each([
    "someone@gmail.com",
    "someone@evilsust.edu",
    "someone@sust.edu.evil.com",
    "someone@notsust.edu",
    "@sust.edu",
    "no-at-sign",
    "a@b@sust.edu",
    "",
    "someone@",
  ])("rejects %j", (email) => {
    expect(isSustEmail(email)).toBe(false);
  });
});

describe("snapshotDepartment", () => {
  it("prefers the department and falls back to the office", () => {
    expect(snapshotDepartment({ department: " Physics ", office: "Registrar" })).toBe("Physics");
    expect(snapshotDepartment({ department: null, office: "Registrar" })).toBe("Registrar");
    expect(snapshotDepartment({ department: "  ", office: " Registrar " })).toBe("Registrar");
    expect(snapshotDepartment({})).toBeNull();
  });
});
