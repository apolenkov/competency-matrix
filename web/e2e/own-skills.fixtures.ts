/**
The block of the own skills on the sheet: how a person fills, saves and removes them.
*/
import { expect, type Locator, type Page } from "@playwright/test";

import { ready } from "./steps.fixtures.ts";

export function block(page: Page): Locator {
  return page.locator(".own-skills");
}

export function row(page: Page, name: string): Locator {
  return block(page).locator(".row", { has: page.getByText(name, { exact: true }) });
}

export function mark(place: Locator, value: string): Locator {
  return place.locator(".personal-marks").getByRole("button", { name: value, exact: true });
}

export async function openOwn(page: Page): Promise<void> {
  await page.goto("/my/rating");
  await expect(block(page)).toBeVisible();
  await ready(page);
}

export async function fillNew(page: Page, name: string, value: string): Promise<void> {
  await block(page).getByRole("button", { name: "+ Добавить навык" }).click();
  await block(page).getByLabel("Название").fill(name);
  await mark(block(page).locator(".personal-edit"), value).click();
}

export async function save(page: Page): Promise<void> {
  await block(page).getByRole("button", { name: "Сохранить", exact: true }).click();
}

export async function add(page: Page, name: string, value: string): Promise<void> {
  await fillNew(page, name, value);
  await save(page);
  await expect(block(page).locator(".personal-edit")).toHaveCount(0);
  await expect(mark(row(page, name), value)).toHaveAttribute("aria-pressed", "true");
}

export async function remove(page: Page, name: string): Promise<void> {
  await row(page, name).getByRole("button", { name: "Удалить" }).click();
  await expect(block(page).getByRole("status").last()).toContainText(`Удалён навык «${name}»`);
  await expect(row(page, name)).toHaveCount(0);
}
