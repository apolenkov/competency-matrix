import assert from "node:assert/strict";
import test from "node:test";

import type { SignedIn } from "../server/auth/session.ts";
import { navOf, type Section } from "./nav.ts";

function person(over: Partial<SignedIn>): SignedIn {
  return {
    personId: "one",
    name: "Иван",
    isAdmin: false,
    isAssessed: false,
    isReviewer: false,
    ...over,
  };
}

function lit(nav: ReturnType<typeof navOf>): string[] {
  return nav.links.filter(({ active }) => active).map(({ title }) => title);
}

test("an administrator gets five sections and no own points unless assessed", () => {
  const nav = navOf(person({ isAdmin: true }), "period");
  assert.deepEqual(
    nav.links.map(({ title }) => title),
    ["Дашборд", "Анализ", "Люди", "Справочники", "Журнал"],
  );
  assert.deepEqual(lit(nav), ["Дашборд"]);
  assert.deepEqual(nav.tabs, []);
});

test("the checking administrator finds the own people on the dashboard, with no point and no tab", () => {
  const checker = person({ isAdmin: true, isReviewer: true });
  assert.deepEqual(navOf(checker, "period").tabs, []);
  const onGroup = navOf(checker, "group");
  assert.deepEqual(lit(onGroup), ["Дашборд"]);
  assert.deepEqual(onGroup.tabs, []);
});

test("the lead keeps his own points and no tabs", () => {
  const nav = navOf(person({ isReviewer: true, isAssessed: true }), "group");
  assert.deepEqual(
    nav.links.map(({ title }) => title),
    ["Моя команда", "Оценить навыки", "Моя карточка", "Журнал"],
  );
  assert.deepEqual(lit(nav), ["Моя команда"]);
  assert.deepEqual(nav.tabs, []);
});

test("the employee keeps his own points and no tabs", () => {
  const nav = navOf(person({ isAssessed: true }), "rating");
  assert.deepEqual(
    nav.links.map(({ title }) => title),
    ["Оценить навыки", "Моя карточка", "Журнал"],
  );
  assert.deepEqual(lit(nav), ["Оценить навыки"]);
  assert.deepEqual(nav.tabs, []);
});

test("an assessed administrator keeps the own points beside the five sections", () => {
  const nav = navOf(person({ isAdmin: true, isAssessed: true }), "card");
  assert.deepEqual(
    nav.links.map(({ title }) => title),
    ["Дашборд", "Анализ", "Люди", "Справочники", "Журнал", "Оценить навыки", "Моя карточка"],
  );
  assert.deepEqual(lit(nav), ["Моя карточка"]);
  assert.deepEqual(nav.tabs, []);
});

test("each tab screen lights its own tab inside the lit section", () => {
  const admin = person({ isAdmin: true });
  const screens: readonly [Section, string, readonly [string, string]][] = [
    ["people", "Люди", ["Список", "/admin/people"]],
    ["teams", "Люди", ["Команды", "/admin/teams"]],
    ["roles", "Справочники", ["Навыки", "/admin/roles"]],
    ["products", "Справочники", ["Продукты", "/admin/dictionaries"]],
    ["jobs", "Справочники", ["Должности", "/admin/dictionaries/jobs"]],
    ["grades", "Справочники", ["Грейды", "/admin/dictionaries/grades"]],
  ];
  for (const [section, sectionTitle, [tabTitle, tabHref]] of screens) {
    const nav = navOf(admin, section);
    assert.deepEqual(lit(nav), [sectionTitle], `${section} lights its section`);
    const active = nav.tabs.filter(({ active }) => active);
    assert.deepEqual(
      active.map(({ title, href }) => [title, href]),
      [[tabTitle, tabHref]],
    );
  }
});

test("the deleted things keep the tabs of the dictionaries and light none", () => {
  const nav = navOf(person({ isAdmin: true }), "deleted");
  assert.deepEqual(lit(nav), ["Справочники"]);
  assert.deepEqual(
    nav.tabs.map(({ title, active }) => [title, active]),
    [
      ["Навыки", false],
      ["Продукты", false],
      ["Должности", false],
      ["Грейды", false],
    ],
  );
});

test("cards and nested screens light their section and carry no tabs", () => {
  const checker = person({ isAdmin: true, isReviewer: true });
  const card = navOf(checker, "person");
  assert.deepEqual(lit(card), ["Люди"]);
  assert.deepEqual(card.tabs, []);
  const role = navOf(checker, "role");
  assert.deepEqual(lit(role), ["Справочники"]);
  assert.deepEqual(role.tabs, []);
  const adminSheet = navOf(checker, "group-review");
  assert.deepEqual(lit(adminSheet), ["Дашборд"]);
  assert.deepEqual(adminSheet.tabs, []);
  const leadWay = navOf(person({ isReviewer: true }), "group-review");
  assert.deepEqual(lit(leadWay), ["Моя команда"]);
  assert.deepEqual(leadWay.tabs, []);
});

test("the analysis is a section of its own without tabs", () => {
  const nav = navOf(person({ isAdmin: true }), "analysis");
  assert.deepEqual(lit(nav), ["Анализ"]);
  assert.deepEqual(nav.tabs, []);
});

const address = (roles: Partial<SignedIn>): string | undefined =>
  navOf(person(roles), "group").cardHref;

test("the name leads to the person's own available card", () => {
  assert.equal(address({ isAssessed: true }), "/my/card");
  assert.equal(address({ isAssessed: true, isAdmin: true }), "/my/card");
  assert.equal(address({ isAdmin: true }), "/admin/person/one");
  assert.equal(address({ isReviewer: true }), undefined);
});

test("the administrator journal stands alone in the main menu", () => {
  const nav = navOf(person({ isAdmin: true, isAssessed: true }), "journal");
  assert.deepEqual(lit(nav), ["Журнал"]);
  assert.deepEqual(nav.tabs, []);
  assert.deepEqual(
    nav.links.filter(({ title }) => title === "Журнал").map(({ href }) => href),
    ["/admin/journal"],
  );
});
