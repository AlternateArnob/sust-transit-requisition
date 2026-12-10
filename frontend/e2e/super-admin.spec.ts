import { expect, test } from "@playwright/test";

import { STAFF, STAFF_PASSWORD, unique } from "./helpers/api.ts";
import { loginViaUi } from "./helpers/ui.ts";

// Super Admin: create a Transport Office account → edit it → deactivate and activate it → delete it
// with its email typed; the own account has no deactivate or delete button.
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

  // Edit: rename.
  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel(/Full name/).fill("E2E Staff Renamed");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(row.getByText("E2E Staff Renamed")).toBeVisible();

  // Deactivate: the dialog says what it ends first, then confirms.
  const dialog = page.getByRole("dialog");
  await row.getByRole("button", { name: "Deactivate" }).click();
  await expect(dialog.getByText(/signed out at once/)).toBeVisible();
  await dialog.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(page.getByText(/was deactivated/)).toBeVisible();
  await expect(row.getByText("Deactivated")).toBeVisible();

  // Activate it again, then delete it: the email has to be typed.
  await row.getByRole("button", { name: "Activate" }).click();
  await expect(page.getByText(/is active again/)).toBeVisible();
  await row.getByRole("button", { name: "Delete" }).click();
  const confirm = dialog.getByRole("button", { name: "Delete permanently" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(/to confirm/).fill(email);
  await confirm.click();
  await expect(page.getByText(/was deleted/)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: email })).toHaveCount(0);

  // Your own account cannot be deactivated or deleted from the list.
  const own = page.getByRole("row").filter({ hasText: STAFF.superAdmin });
  await expect(own.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(own.getByRole("button", { name: "Deactivate" })).toHaveCount(0);
  await expect(own.getByRole("button", { name: "Delete" })).toHaveCount(0);

  // The dashboard shows the server's account counts.
  await page.goto("/admin");
  await expect(page.getByText("Deactivated Accounts")).toBeVisible();
});
