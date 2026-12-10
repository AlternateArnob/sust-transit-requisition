import { expect, test } from "@playwright/test";

import {
  apiContext,
  call,
  createDriver,
  createTeacher,
  createVehicle,
  login,
  STAFF,
  STAFF_PASSWORD,
  submitRequisition,
  unique,
} from "./helpers/api.ts";
import { loginViaUi, openStaffRequisition } from "./helpers/ui.ts";

// Transport Administrator: approve per trip → reset the decision → send back to the In-Charge →
// (after re-forwarding) approve → duty slip → confirmation slip.
test("transport administrator journey", async ({ page }) => {
  const api = await apiContext();
  const inCharge = await login(api, STAFF.inCharge, STAFF_PASSWORD);
  const teacher = await createTeacher(api, "ta-teacher");
  const driver = await createDriver(api, inCharge, unique("Driver"));
  const vehicle = await createVehicle(api, inCharge, unique("TA-"), { permanentDriverId: driver });

  const purpose = unique("Administrator trip");
  const requisition = await submitRequisition(api, teacher.token, "personal", purpose);
  await call(api, inCharge, "put", `/trips/${requisition.tripId}/allocation`, {
    vehicleId: vehicle,
  });
  await call(api, inCharge, "post", `/requisitions/${requisition.id}/forward`);

  await loginViaUi(page, STAFF.administrator, STAFF_PASSWORD);
  await page.goto("/admin/requisitions");
  await openStaffRequisition(page, purpose);

  // Approve, then undo the decision.
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByRole("button", { name: "Undo decision" }).click();

  // Send the whole requisition back to the In-Charge with remarks.
  await page.getByRole("button", { name: "Send Back to Transport In-Charge" }).click();
  await page.getByRole("textbox").fill("The vehicle is too small for this trip.");
  await page.getByRole("button", { name: "Confirm Send Back" }).click();
  await expect(page.getByRole("row").filter({ hasText: purpose })).toHaveCount(0);

  // The In-Charge re-forwards; the Administrator approves and produces the slips.
  await call(api, inCharge, "post", `/requisitions/${requisition.id}/forward`);
  await page.goto("/admin/requisitions");
  await openStaffRequisition(page, purpose);
  await page.getByRole("button", { name: "Approve", exact: true }).click();

  const duty = page.waitForEvent("download");
  await page.getByRole("button", { name: /Generate Duty Slip/ }).click();
  expect((await duty).suggestedFilename()).toMatch(/\.pdf$/i);

  const confirmation = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Confirmation Slip" }).click();
  expect((await confirmation).suggestedFilename()).toMatch(/\.pdf$/i);
});
