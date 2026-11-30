import { expect, type Page } from "@playwright/test";

/** Signs in on the real login screen and waits for the role's landing page. */
export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("you@sust.edu").fill(email);
  await page.getByPlaceholder("••••••••").fill(password);
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page).toHaveURL(/\/(admin|dashboard)/);
}

/** Opens the requisition in the staff list by its purpose text. */
export async function openStaffRequisition(page: Page, purpose: string): Promise<void> {
  const row = page.getByRole("row").filter({ hasText: purpose });
  await row.getByRole("button", { name: "View" }).click();
}
