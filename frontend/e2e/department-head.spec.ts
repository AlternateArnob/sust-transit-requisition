import { expect, test } from "@playwright/test";
import {
  STAFF,
  STAFF_PASSWORD,
  USER_PASSWORD,
  apiContext,
  createTeacher,
  login,
  makeDepartmentHead,
  submitRequisition,
  unique,
} from "./helpers/api.ts";
import { loginViaUi } from "./helpers/ui.ts";

// Department Head: inbox → recommend / send back → "Recommended by me"; applies for own requisitions.
test("department head journey", async ({ page }) => {
  const api = await apiContext();
  const superAdmin = await login(api, STAFF.superAdmin, STAFF_PASSWORD);

  const head = await createTeacher(api, "head");
  await makeDepartmentHead(api, superAdmin, head.id);
  const teacher = await createTeacher(api, "teacher");

  // Two official requisitions from the head's department wait for a recommendation.
  const toRecommend = unique("Recommend me");
  const toSendBack = unique("Send me back");
  const first = await submitRequisition(api, teacher.token, "official", toRecommend);
  const second = await submitRequisition(api, teacher.token, "official", toSendBack);
  expect(first.status).toBe("Pending Recommendation");

  await loginViaUi(page, head.email, USER_PASSWORD);
  await page.goto("/admin/recommender");
  await expect(page.getByRole("heading", { name: "Requests" })).toBeVisible();
  await expect(page.getByText(toRecommend)).toBeVisible();
  await expect(page.getByText(toSendBack)).toBeVisible();

  // Recommend the first.
  await page.goto(`/admin/recommender/${first.id}`);
  await page.getByRole("button", { name: "Recommend", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/recommender$/);
  await expect(page.getByText(toRecommend)).toHaveCount(0);

  // Send the second back with a note.
  await page.goto(`/admin/recommender/${second.id}`);
  await page.getByRole("button", { name: "Send back to applicant" }).click();
  await page.getByRole("textbox").fill("Please attach the approval letter.");
  await page.getByRole("button", { name: "Send back", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/recommender$/);
  await expect(page.getByText(toSendBack)).toHaveCount(0);

  // "Recommended by me" lists only the first.
  await page.goto("/admin/recommender/history");
  await expect(page.getByRole("heading", { name: "Recommended by me" })).toBeVisible();
  await expect(page.getByText(toRecommend)).toBeVisible();
  await expect(page.getByText(toSendBack)).toHaveCount(0);

  // The head also applies for their own requisitions; the dashboard counts only those.
  const own = unique("Head own trip");
  await submitRequisition(api, head.token, "personal", own);
  await page.goto("/admin");
  await expect(page.getByText("Total Requisitions")).toBeVisible();
  await page.goto("/my-requisitions");
  await expect(page.getByText(own)).toBeVisible();
  await expect(page.getByText(toRecommend)).toHaveCount(0);
});
