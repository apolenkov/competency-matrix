// Requires the configured training identity provider.
import { expect, type Page, test } from "@playwright/test";

const PASSWORD = process.env.TRAINING_PASSWORD ?? "";

async function throughCompany(page: Page, username: string): Promise<void> {
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Войти через учётную запись компании" }).click();
  await page.locator("#username").fill(username);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("#kc-login").click();
}

test("the same person signs in twice through the provider", async ({ page, context }) => {
  await throughCompany(page, "denis-polyansky");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("самооценка");
  await expect(page.locator(".who")).toContainText("Денис Полянский");
  // The application forgets the person, the provider remembers and does not ask the password again.
  await context.clearCookies({ name: "matrix_session" });
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Войти через учётную запись компании" }).click();
  await expect(page.locator(".who")).toContainText("Денис Полянский");
  await expect(page).toHaveURL(/\/my\/rating/u);
});

test("a person outside the list is refused", async ({ page }) => {
  await throughCompany(page, "stranger");
  await expect(page.getByText("Вас нет в списке. Попросите администратора")).toBeVisible();
  await page.goto("/my/rating");
  await expect(page).toHaveURL(/sign-in/u);
});
