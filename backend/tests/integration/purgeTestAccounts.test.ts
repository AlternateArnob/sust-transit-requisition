import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { purgeTestAccounts } from "../../src/services/purgeTestAccounts.js";
import { createRefreshToken } from "../../src/services/tokens.js";
import { db, truncateAll } from "../helpers/db.js";
import {
  createDirectoryPerson,
  createRequisition,
  createTrip,
  createUser,
} from "../helpers/factories.js";
import { createFileRow } from "../helpers/session.js";

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await db.destroy();
});

const exists = async (table: string, where: Record<string, unknown>) =>
  (await db(table).where(where).first()) !== undefined;

/** An old test account with a requisition, a trip, a signature, a notification, an OTP row and a session. */
async function oldAccount(role: "Applicant" | "DepartmentHead") {
  const user = await createUser({ role, is_verified: 1 });
  const requisition = await createRequisition(user.id as string);
  await createTrip(requisition.id as string);
  const file = await createFileRow(user.id);
  await db("users").where({ id: user.id }).update({ signature_file_id: file.id });
  await db("notifications").insert({
    id: crypto.randomUUID(),
    recipient_user_id: user.id,
    type: "Test",
    message: "hello",
    link_type: "requisition",
    link_id: requisition.id,
  });
  await db("otp_challenges").insert({
    id: crypto.randomUUID(),
    email: user.email,
    code_hash: "x",
    expires_at: new Date(Date.now() + 600_000),
    last_sent_at: new Date(),
  });
  await createRefreshToken(user.id as string);
  return { user, requisition, file };
}

describe("purge of the test accounts", () => {
  it("a dry run only counts; --yes deletes the old accounts and what hangs off them, and keeps the rest", async () => {
    const applicant = await oldAccount("Applicant");
    const head = await oldAccount("DepartmentHead");

    const person = await createDirectoryPerson();
    const linked = await createUser({ email: person.email, directory_person_id: person.id });
    const linkedRequisition = await createRequisition(linked.id as string);
    const system = await Promise.all(
      ["SuperAdmin", "TransportInCharge", "TransportAdministrator"].map((role) =>
        createUser({ role, is_verified: 1 }),
      ),
    );

    // Dry run: the counts are there, nothing is gone.
    const dry = await purgeTestAccounts({ apply: false });
    expect(dry).toMatchObject({ applied: false, blockers: [] });
    expect(dry.counts).toMatchObject({
      accounts: 2,
      requisitions: 2,
      trips: 2,
      files: 2,
      notifications: 2,
      otpChallenges: 2,
      refreshTokens: 2,
    });
    expect(await db("users").count({ n: "*" }).first()).toMatchObject({ n: 6 });
    expect(await exists("requisitions", { id: applicant.requisition.id })).toBe(true);

    // --yes: the old accounts and their rows are gone.
    const done = await purgeTestAccounts({ apply: true });
    expect(done).toMatchObject({ applied: true, blockers: [] });
    expect(done.counts.accounts).toBe(2);
    for (const old of [applicant, head]) {
      expect(await exists("users", { id: old.user.id })).toBe(false);
      expect(await exists("requisitions", { id: old.requisition.id })).toBe(false);
      expect(await exists("trips", { requisition_id: old.requisition.id })).toBe(false);
      expect(await exists("files", { id: old.file.id })).toBe(false);
      expect(await exists("notifications", { recipient_user_id: old.user.id })).toBe(false);
      expect(await exists("otp_challenges", { email: old.user.email })).toBe(false);
      expect(await exists("refresh_tokens", { user_id: old.user.id })).toBe(false);
    }

    // The system accounts and the linked account (with its requisition) survive.
    for (const account of system) expect(await exists("users", { id: account.id })).toBe(true);
    expect(await exists("users", { id: linked.id })).toBe(true);
    expect(await exists("requisitions", { id: linkedRequisition.id })).toBe(true);

    // Run again: nothing left to do.
    expect((await purgeTestAccounts({ apply: true })).counts.accounts).toBe(0);
  });
});
