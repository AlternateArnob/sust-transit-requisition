import { expect, test } from "@playwright/test";

import {
  addToDirectory,
  apiContext,
  call,
  createDriver,
  createVehicle,
  login,
  PNG,
  requisitionBody,
  STAFF,
  STAFF_PASSWORD,
  submitRequisition,
  unique,
  USER_PASSWORD,
} from "./helpers/api.ts";
import { latestOtpCode } from "./helpers/mail.ts";

// Applicant: register → OTP → profile/signature → apply → sent back → edit → resubmit → approval →
// confirmation slip → mileage. The onboarding and the applicant's own screens are driven in the
// browser; the Transport Office steps in between are API calls (the staff screens have their own specs).
test("applicant journey", async ({ page }) => {
  const api = await apiContext();
  const email = `${unique("applicant")}@sust.edu`;

  // Registration needs the university records: the Super Admin lists the person first.
  await addToDirectory(api, email, "E2E Applicant");

  // An address that is not in the records is turned away.
  await page.goto("/register");
  await page.getByPlaceholder("you@sust.edu").fill(`${unique("stranger")}@sust.edu`);
  await page.getByRole("button", { name: /Send verification code/ }).click();
  await expect(page.getByText("Your email is not in the university records.")).toBeVisible();

  // Register and confirm the code from the mail inbox.
  await page.goto("/register");
  await page.getByPlaceholder("you@sust.edu").fill(email);
  await page.getByRole("button", { name: /Send verification code/ }).click();
  await expect(page.getByText("Verify your email")).toBeVisible();
  const code = await latestOtpCode(email);
  for (const [index, digit] of [...code].entries()) {
    await page.getByLabel(`OTP digit ${index + 1}`).fill(digit);
  }
  await page.getByRole("button", { name: /Verify/ }).click();

  // Who the person is comes from the records and is only shown; the page asks for the rest.
  await expect(page).toHaveURL(/profile-setup/);
  await expect(page.getByText("E2E Applicant").first()).toBeVisible();
  await expect(page.getByText("Teacher", { exact: true })).toBeVisible();
  await expect(page.getByLabel(/Full name/)).toHaveCount(0);
  await page.getByLabel(/Mobile/).fill("01711111111");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "signature.png", mimeType: "image/png", buffer: PNG });
  await page.getByLabel(/^Password/).fill(USER_PASSWORD);
  await page.getByLabel(/Confirm password/).fill(USER_PASSWORD);
  await page.getByRole("button", { name: /Save Profile/ }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  // Apply (API: the long form is covered by unit tests), then the In-Charge sends it back with a note.
  const token = await login(api, email, USER_PASSWORD);
  const purpose = unique("Applicant trip");
  const requisition = await submitRequisition(api, token, "personal", purpose);
  const inCharge = await login(api, STAFF.inCharge, STAFF_PASSWORD);
  await call(api, inCharge, "post", `/requisitions/${requisition.id}/send-back-to-applicant`, {
    remarks: "Please add the exact destination.",
  });

  await page.goto("/my-requisitions");
  const row = page.getByRole("row").filter({ hasText: purpose });
  await expect(row.getByText("Information Requested")).toBeVisible();
  await expect(row.getByRole("button", { name: "Edit and Resubmit" })).toBeVisible();

  // Resubmit, then the Transport Office allocates, forwards and approves.
  await call(
    api,
    token,
    "put",
    `/requisitions/${requisition.id}/resubmit`,
    requisitionBody("personal", purpose),
  );
  const administrator = await login(api, STAFF.administrator, STAFF_PASSWORD);
  const driver = await createDriver(api, inCharge, unique("Driver"));
  const vehicle = await createVehicle(api, inCharge, unique("APP-"), { permanentDriverId: driver });
  await call(api, inCharge, "put", `/trips/${requisition.tripId}/allocation`, {
    vehicleId: vehicle,
  });
  await call(api, inCharge, "post", `/requisitions/${requisition.id}/forward`);
  await call(api, administrator, "post", `/trips/${requisition.tripId}/approve`);

  // The applicant sees the approval and downloads the confirmation slip.
  await page.goto("/my-requisitions");
  await expect(
    page.getByRole("row").filter({ hasText: purpose }).getByText("Approved"),
  ).toBeVisible();
  await page
    .getByRole("row")
    .filter({ hasText: purpose })
    .getByRole("button", { name: "View" })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Confirmation Slip" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/i);

  // Trip completed and mileage recorded by the Transport Office; the applicant then sees it.
  await call(api, inCharge, "post", `/trips/${requisition.tripId}/complete`);
  await call(api, inCharge, "post", `/trips/${requisition.tripId}/mileage`, { distanceKm: 12.5 });
  await page.goto("/my-mileage");
  await expect(page.getByText(purpose)).toBeVisible();
  await expect(page.getByText(/12\.5/)).toBeVisible();
});
