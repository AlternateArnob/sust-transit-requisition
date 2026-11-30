import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { resetRateLimitStores } from "../../src/middleware/rateLimit.js";
import { db, truncateAll } from "../helpers/db.js";
import {
  DEPARTMENT,
  createHead,
  createOnboardedUser,
  createStaff,
  officialTrip,
  submitBody,
} from "../helpers/requisitions.js";
import { bearer } from "../helpers/session.js";
import { allocate, approvedRequisition, forwardedRequisition, post } from "../helpers/workflow.js";

// Part 1 §13: every workflow event must produce exactly the specified notifications, no more and no
// fewer, with the specified recipients, type, link and wording. Each case runs one event from a
// clean database and compares the complete set of rows written by it.

const BASE = env.API_BASE_PATH;
const app = createApp();

type Row = Record<string, unknown>;

interface Expected {
  to: Row;
  type: string;
  message: string;
  linkType?: "requisition" | "user";
  linkId: string;
}

const officialBody = () =>
  submitBody({ requisitionType: "Departmental/Official", trips: [officialTrip()] });
const create = async (user: Row, body: object): Promise<{ id: string; trips: { id: string }[] }> =>
  (await request(app).post(`${BASE}/requisitions`).set(bearer(user)).send(body)).body;
const send = (method: "put" | "patch", user: Row, path: string, body: object) =>
  request(app)[method](`${BASE}${path}`).set(bearer(user)).send(body);
const ok = (res: request.Response) => {
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  return res;
};
const nameOf = (user: Row): string => String(user.full_name ?? user.email);

/** Every notification written since the last call, as `[recipientId, type, message, link]`. */
async function written() {
  const rows = await db("notifications").orderBy("recipient_user_id").orderBy("type");
  await db("notifications").delete();
  return rows.map((row) => ({
    to: row.recipient_user_id as string,
    type: row.type as string,
    message: row.message as string,
    linkType: row.link_type as string,
    linkId: row.link_id as string,
  }));
}

function expectExactly(actual: Awaited<ReturnType<typeof written>>, expected: Expected[]) {
  const wanted = expected
    .map((e) => ({
      to: e.to.id as string,
      type: e.type,
      message: e.message,
      linkType: e.linkType ?? "requisition",
      linkId: e.linkId,
    }))
    .sort((a, b) => a.to.localeCompare(b.to) || a.type.localeCompare(b.type));
  expect(actual).toEqual(wanted);
}

beforeEach(async () => {
  await truncateAll();
  resetRateLimitStores();
});
afterAll(() => db.destroy());

describe("notification catalogue (Part 1 §13)", () => {
  it("1. submit needing a recommendation → in-scope active heads only", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const secondHead = await createHead({ department: DEPARTMENT });
    await createHead({ department: DEPARTMENT }, { is_active: 0 });
    await createHead({ department: "Physics" });
    await createStaff("TransportInCharge");
    await createStaff("SuperAdmin");
    const teacher = await createOnboardedUser("Teacher");

    const created = await create(teacher, officialBody());
    expectExactly(
      await written(),
      [head, secondHead].map((to) => ({
        to,
        type: "New Requisition",
        message: `${nameOf(teacher)} submitted an official requisition (Departmental/Official) awaiting your recommendation.`,
        linkId: created.id,
      })),
    );
  });

  it("2. submit needing no recommendation → every active Transport In-Charge", async () => {
    const tic = await createStaff("TransportInCharge");
    await createStaff("TransportInCharge", { is_active: 0 });
    await createStaff("TransportAdministrator");
    const teacher = await createOnboardedUser("Teacher");

    const created = await create(teacher, submitBody());
    expectExactly(await written(), [
      {
        to: tic,
        type: "New Requisition",
        message: `${nameOf(teacher)} submitted a Personal requisition (1 trip)`,
        linkId: created.id,
      },
    ]);
  });

  it("3a. resubmit routed to the head → in-scope heads (Resubmission)", async () => {
    const head = await createHead({ department: DEPARTMENT });
    await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher, officialBody());
    ok(await post(head, `/requisitions/${created.id}/send-back-to-applicant`, { remarks: "Fix" }));
    await written();

    ok(
      await send("put", teacher, `/requisitions/${created.id}/resubmit`, {
        requisitionType: "Departmental/Official",
        purpose: "Corrected",
        declarationConfirmed: true,
        trips: [officialTrip({ id: created.trips[0]!.id })],
      }),
    );
    expectExactly(await written(), [
      {
        to: head,
        type: "Resubmission",
        message: `${nameOf(teacher)} resubmitted a corrected Departmental/Official requisition (1 trip).`,
        linkId: created.id,
      },
    ]);
  });

  it("3b. resubmit after the In-Charge sent it back → every active Transport In-Charge", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const tic = await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher, officialBody());
    ok(await post(head, `/requisitions/${created.id}/recommend`));
    ok(await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, { note: "Fix" }));
    await written();

    ok(
      await send("put", teacher, `/requisitions/${created.id}/resubmit`, {
        requisitionType: "Departmental/Official",
        purpose: "Corrected",
        declarationConfirmed: true,
        trips: [officialTrip({ id: created.trips[0]!.id })],
      }),
    );
    expectExactly(await written(), [
      {
        to: tic,
        type: "Resubmission",
        message: `${nameOf(teacher)} resubmitted a corrected Departmental/Official requisition (1 trip).`,
        linkId: created.id,
      },
    ]);
  });

  it("4. head recommends → every Transport In-Charge (New Requisition) and the applicant (Recommendation)", async () => {
    const head = await createHead({ department: DEPARTMENT });
    const tic = await createStaff("TransportInCharge");
    await createStaff("TransportAdministrator");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher, officialBody());
    await written();

    ok(await post(head, `/requisitions/${created.id}/recommend`, { message: "Approved by me" }));
    expectExactly(await written(), [
      {
        to: tic,
        type: "New Requisition",
        message: `${nameOf(teacher)}'s requisition was recommended by ${nameOf(head)} and is awaiting Transport Office review. Message: "Approved by me"`,
        linkId: created.id,
      },
      {
        to: teacher,
        type: "Recommendation",
        message: `Your requisition was recommended by ${nameOf(head)} and forwarded to the Transport Office.`,
        linkId: created.id,
      },
    ]);
  });

  it("5. head rejects → the applicant only", async () => {
    const head = await createHead({ department: DEPARTMENT });
    await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher, officialBody());
    await written();

    ok(
      await post(head, `/requisitions/${created.id}/reject`, {
        reason: "Other",
        remarks: "Not needed",
      }),
    );
    expectExactly(await written(), [
      {
        to: teacher,
        type: "Recommendation",
        message: `Your requisition was rejected by ${nameOf(head)}: Other — Not needed.`,
        linkId: created.id,
      },
    ]);
  });

  it("6. head sends back → the applicant only", async () => {
    const head = await createHead({ department: DEPARTMENT });
    await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher, officialBody());
    await written();

    ok(
      await post(head, `/requisitions/${created.id}/send-back-to-applicant`, {
        remarks: "Add dates",
      }),
    );
    expectExactly(await written(), [
      {
        to: teacher,
        type: "Sent Back to Applicant",
        message: `Your requisition was sent back by ${nameOf(head)}: Add dates`,
        linkId: created.id,
      },
    ]);
  });

  it("7a. In-Charge sends back with a note → the applicant", async () => {
    const tic = await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher, submitBody());
    await written();

    ok(
      await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, { note: "Wrong date" }),
    );
    expectExactly(await written(), [
      {
        to: teacher,
        type: "Sent Back to Applicant",
        message:
          "Your requisition was sent back by the Transport In-Charge for correction: Wrong date",
        linkId: created.id,
      },
    ]);
  });

  it("7b. In-Charge sends back without a note → the applicant (different wording)", async () => {
    const tic = await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher, submitBody());
    await written();

    ok(await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, {}));
    expectExactly(await written(), [
      {
        to: teacher,
        type: "Sent Back to Applicant",
        message:
          "Your requisition was sent back by the Transport In-Charge for correction. Please review it, edit and resubmit.",
        linkId: created.id,
      },
    ]);
  });

  it("8. In-Charge forwards → every active Transport Administrator", async () => {
    const tic = await createStaff("TransportInCharge");
    const firstTa = await createStaff("TransportAdministrator");
    const secondTa = await createStaff("TransportAdministrator");
    await createStaff("TransportAdministrator", { is_active: 0 });
    const applicant = await createOnboardedUser("Teacher");
    const created = await create(applicant, submitBody());
    await allocate(tic, created.trips[0]!.id);
    await written();

    ok(await post(tic, `/requisitions/${created.id}/forward`));
    expectExactly(
      await written(),
      [firstTa, secondTa].map((to) => ({
        to,
        type: "Forwarded to Administrator",
        message: `${nameOf(applicant)}'s requisition has a vehicle assigned and is ready for your decision.`,
        linkId: created.id,
      })),
    );
  });

  it("9. Administrator approves a trip → the applicant", async () => {
    const { ta, applicant, id, tripIds } = await forwardedRequisition();
    await written();
    ok(await post(ta, `/trips/${tripIds[0]}/approve`));
    expectExactly(await written(), [
      {
        to: applicant,
        type: "Trip Approved",
        message: "One of your trips was approved.",
        linkId: id,
      },
    ]);
  });

  it("10. Administrator rejects a trip → the applicant", async () => {
    const { ta, applicant, id, tripIds } = await forwardedRequisition();
    await written();
    ok(
      await post(ta, `/trips/${tripIds[0]}/reject`, {
        reason: "Vehicle unavailable",
        remarks: "Broken",
      }),
    );
    expectExactly(await written(), [
      {
        to: applicant,
        type: "Trip Rejected",
        message: "One of your trips was rejected — Vehicle unavailable: Broken.",
        linkId: id,
      },
    ]);
  });

  it("10b. resetting a trip decision tells nobody", async () => {
    const { ta, tripIds } = await forwardedRequisition(2); // one trip stays Pending: still decidable
    ok(await post(ta, `/trips/${tripIds[0]}/approve`));
    await written();
    ok(await post(ta, `/trips/${tripIds[0]}/reset-decision`));
    expect(await written()).toEqual([]);
  });

  it("11. Administrator sends back to the In-Charge → every active Transport In-Charge", async () => {
    const { ta, tic, id } = await forwardedRequisition();
    const secondTic = await createStaff("TransportInCharge");
    await createStaff("TransportInCharge", { is_active: 0 });
    await written();

    ok(
      await post(ta, `/requisitions/${id}/send-back-to-in-charge`, { remarks: "Use another bus" }),
    );
    expectExactly(
      await written(),
      [tic, secondTic].map((to) => ({
        to,
        type: "Sent Back to Transport In Charge",
        message: "Transport Administrator sent this requisition back: Use another bus",
        linkId: id,
      })),
    );
  });

  it("12. Super Admin changes role / active → the affected user (user link)", async () => {
    const admin = await createStaff("SuperAdmin");
    const target = await createStaff("TransportInCharge");
    await written();

    ok(await send("patch", admin, `/users/${target.id}`, { role: "TransportAdministrator" }));
    expectExactly(await written(), [
      {
        to: target,
        type: "Account Status Changed",
        message: "Your account was role changed to TransportAdministrator by a Super Admin.",
        linkType: "user",
        linkId: target.id as string,
      },
    ]);

    ok(await send("patch", admin, `/users/${target.id}`, { isActive: false }));
    expectExactly(await written(), [
      {
        to: target,
        type: "Account Status Changed",
        message: "Your account was deactivated by a Super Admin.",
        linkType: "user",
        linkId: target.id as string,
      },
    ]);
  });

  it("13. submit with no Department Head configured → every active Super Admin (Configuration)", async () => {
    const admin = await createStaff("SuperAdmin");
    await createStaff("SuperAdmin", { is_active: 0 });
    await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");

    const created = await create(teacher, officialBody());
    expectExactly(await written(), [
      {
        to: admin,
        type: "Configuration",
        message: `No Department Head is configured for ${DEPARTMENT}.`,
        linkId: created.id,
      },
    ]);
  });

  it("14. mileage recorded → the applicant (Mileage Recorded)", async () => {
    const { tic, applicant, id, tripIds } = await approvedRequisition(1, {
      requisitionType: "Personal",
    });
    ok(await post(tic, `/trips/${tripIds[0]}/complete`));
    await written();

    ok(await post(tic, `/trips/${tripIds[0]}/mileage`, { distanceKm: 12 }));
    expectExactly(await written(), [
      {
        to: applicant,
        type: "Mileage Recorded",
        message: "Mileage was recorded for your trip(s).",
        linkId: id,
      },
    ]);
  });

  it("rolls the notification back with the event when the event fails", async () => {
    const tic = await createStaff("TransportInCharge");
    const teacher = await createOnboardedUser("Teacher");
    const created = await create(teacher, submitBody());
    await written();
    // Sending back twice: the second call is rejected by the state check, so nothing is written.
    ok(await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, {}));
    await written();
    expect((await post(tic, `/requisitions/${created.id}/send-back-to-applicant`, {})).status).toBe(
      409,
    );
    expect(await written()).toEqual([]);
  });
});
