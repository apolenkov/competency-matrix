// A new password named in a shared browser, and what the sign-in form takes from the address.
import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { openCard, pathOf, pickPerson, signInAs } from "./steps.fixtures.ts";

const ADMIN = "Нина Полевая";
const NEWCOMER = "Павел Рощин";

test("a new password in the browser of somebody else opens the pages of its owner", async ({
  page,
  browser,
}) => {
  const previous = "Ольга Ключева";
  await signInAs(page, ADMIN);
  await openCard(page, NEWCOMER);
  await page.getByRole("button", { name: "Ссылка для входа" }).click();
  const address = await page.locator(".pf-address").innerText();
  const [path = "", token = ""] = address.split("#", 2);
  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await signInAs(other, previous);

  const context = await browser.newContext();
  const shared = await context.newPage();
  await signInAs(shared, previous);
  await shared.goto(`${path}?from=${encodeURIComponent("/my/card")}#${token}`);
  const password = `training-${randomUUID()}`;
  await shared.getByLabel("Новый пароль").fill(password);
  await shared.getByRole("button", { name: "Сохранить пароль" }).click();
  await shared.getByRole("link", { name: "Войти", exact: true }).click();
  await expect(shared.getByLabel("Почта")).toHaveValue("pavel-roshchin@example.test");
  expect(pathOf(shared)).toBe(`/sign-in?from=${encodeURIComponent("/my/card")}`);
  await shared.getByLabel("Пароль", { exact: true }).fill(password);
  await shared.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(shared).toHaveURL(/\/my\/card$/u);
  await expect(shared.locator(".who")).toContainText(NEWCOMER);
  await context.close();

  await other.goto("/my/card");
  await expect(other.locator(".who")).toContainText(previous);
  await elsewhere.close();

  // The training list no longer knows the password that the person has named.
  const later = await browser.newContext();
  const listed = await later.newPage();
  await listed.goto("/sign-in");
  await pickPerson(listed, NEWCOMER);
  await expect(listed.getByLabel("Пароль", { exact: true })).toHaveValue("");
  await later.close();
});

test("only an address of the mail is taken from the fragment, and a later one touches nothing", async ({
  page,
}) => {
  const email = page.getByLabel("Почта");
  const go = async (hash: string): Promise<void> => {
    await page.evaluate((next) => {
      globalThis.location.hash = next;
    }, hash);
  };
  await page.goto("/sign-in#mail=person%40example.test");
  await expect(email).toHaveValue("person@example.test");
  // Another document: a change of the fragment alone would not load the page again.
  await page.goto("about:blank");
  await page.goto("/sign-in#help");
  await pickPerson(page, NEWCOMER);
  await page.getByLabel("Учебный вход, люди выдуманы").selectOption("");
  await expect(email).toHaveValue("");
  await email.fill("typed@example.test");
  await go("mail=other%40example.test");
  await go("help");
  await expect(email).toHaveValue("typed@example.test");
});
