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

// Transport In-Charge: assign a vehicle (all vehicles listed, blockers from the server) → forward →
// after approval download the driver slip → mark completed → record mileage.
test("transport in-charge journey", async ({ page }) => {
  const api = await apiContext();
  const inCharge = await login(api, STAFF.inCharge, STAFF_PASSWORD);
  const administrator = await login(api, STAFF.administrator, STAFF_PASSWORD);
  const teacher = await createTeacher(api, "ic-teacher");

  const driver = await createDriver(api, inCharge, unique("Driver"));
  const withDriver = unique("IC-A-");
  const other = unique("IC-B-");
  await createVehicle(api, inCharge, withDriver, { permanentDriverId: driver });
  await createVehicle(api, inCharge, other);

  const purpose = unique("In-Charge trip");
  const requisition = await submitRequisition(api, teacher.token, "personal", purpose);
  expect(requisition.status).toBe("Pending on Transport Office");

  await loginViaUi(page, STAFF.inCharge, STAFF_PASSWORD);
  await page.goto("/admin/requisitions");
  await openStaffRequisition(page, purpose);

  // The picker lists every vehicle; choose the one with a permanent driver.
  await page.getByRole("button", { name: "Assign Vehicle" }).click();
  await expect(page.getByText(other)).toBeVisible();
  await page
    .getByText(withDriver)
    .locator("xpath=ancestor::div[.//button[text()='Select']][1]")
    .getByRole("button", { name: "Select" })
    .click();
  await expect(page.getByRole("button", { name: "Change Vehicle" })).toBeVisible();

  await page.getByRole("button", { name: "Forward to Administrator" }).click();
  await expect(page.getByRole("button", { name: "Forward to Administrator" })).toHaveCount(0);

  // The Administrator approves (their own spec drives that screen); the In-Charge then continues.
  await call(api, administrator, "post", `/trips/${requisition.tripId}/approve`);
  await page.goto("/admin/requisitions");
  await page.getByRole("button", { name: "Approved" }).click();
  await openStaffRequisition(page, purpose);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Driver Slip" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/i);

  await page.getByRole("button", { name: "Mark Completed" }).click();
  await page.getByRole("button", { name: "Record Mileage" }).click();
  await page.getByRole("spinbutton").fill("18");
  await page.getByRole("button", { name: "Record Mileage" }).last().click();
  await expect(page.getByText(/18/)).toBeVisible();
});
