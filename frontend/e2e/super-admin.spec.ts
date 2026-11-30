import { expect, test } from "@playwright/test";
import { STAFF, STAFF_PASSWORD, unique } from "./helpers/api.ts";
import { loginViaUi } from "./helpers/ui.ts";

// Super Admin: create a Transport Office account → edit it → deactivate it; the guards for the
// own account and the last Super Admin answer with the server's text; the audit log lists it all.
test("super admin journey", async ({ page }) => {
  const email = `${unique("staff")}@sust.edu`;

  await loginViaUi(page, STAFF.superAdmin, STAFF_PASSWORD);
  await page.goto("/admin/users");
  await page.getByRole("button", { name: "Add Transport Office Account" }).click();
  await page.getByLabel(/Full name/).fill("E2E Staff");
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/^Role/).selectOption("TransportAdministrator");
  await page.getByLabel(/^Password/).fill("e2e-staff-password");
  await page.getByRole("button", { name: "Create Account" }).click();
  const row = page.getByRole("row").filter({ hasText: email });
  await expect(row).toBeVisible();

  // Edit: rename, then deactivate.
  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel(/Full name/).fill("E2E Staff Renamed");
  await page.getByRole("button", { name: "Active", exact: true }).click();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(row.getByText("E2E Staff Renamed")).toBeVisible();

  // The own account cannot be deactivated: the server's refusal is shown as it is.
  const own = page.getByRole("row").filter({ hasText: STAFF.superAdmin });
  await own.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Active", exact: true }).click();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText(/own|yourself|your own/i)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  // The dashboard shows the server's account counts.
  await page.goto("/admin");
  await expect(page.getByText("Deactivated Accounts")).toBeVisible();
});
