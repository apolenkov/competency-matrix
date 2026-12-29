import assert from "node:assert/strict";
import test from "node:test";

import type { PeopleListRow } from "../../contract/people.ts";
import { RATING_MODE } from "../../contract/rating-mode.ts";
import {
  chosenNames,
  countText,
  filtered,
  groupsOf,
  moreRoles,
  notRated,
  notYet,
  peopleHref,
  phoneLine,
  selectionOf,
  sideWord,
} from "./grouping.ts";

const first: PeopleListRow = {
  personId: "a",
  name: "А",
  team: null,
  ratingMode: RATING_MODE.withLead,
  sides: null,
  isFemale: false,
  isAdmin: false,
  grade: null,
  jobTitle: null,
  lead: { id: "l", name: "Лид" },
  role: null,
  roles: ["Library", "Archive"].map((name, catalogIndex) => ({
    name,
    catalogIndex,
    level: "Senior",
    points: 800,
    nextLevel: null,
    skills: [],
    reason: null,
    missing: 0,
  })),
  products: [
    { id: "1", name: "Сигнал" },
    { id: "2", name: "Вектор" },
  ],
  reviewId: "r",
  isClosed: false,
  state: "rated",
  draft: null,
  assessed: true,
  isLeadSent: true,
  canRate: true,
  isIssued: false,
};
const rows = [
  first,
  { ...first, personId: "b", name: "Б", lead: null, roles: [], assessed: false, products: [] },
];

test("a person with two roles counts once and neither a missing role nor a missing lead drops a row", () => {
  const groups = groupsOf(rows, "roles");
  assert.deepEqual(
    groups.map((group) => group.title),
    ["Library", "Archive", "ждёт оценки"],
  );
  assert.deepEqual(
    groups.map((group) => group.rows[0]?.personId),
    ["a", "a", "b"],
  );
  assert.equal(groupsOf(rows, "leads").length, 2);
  assert.equal(countText(rows), "Оценён 1 из 2");
  assert.equal(groupsOf([{ ...first, roles: [] }], "roles")[0]?.title, "подходящей роли нет");
});

test("role groups follow the period catalogue before hidden and outside rows", () => {
  // As the server sends a person without an open review: no role, no state, no review.
  const outside = {
    ...first,
    personId: "out",
    roles: [],
    assessed: null,
    reviewId: null,
    state: "none" as const,
  };
  const hidden = { ...outside, personId: "hidden", state: "hidden" as const };
  const reversed = { ...first, roles: first.roles.toReversed() };
  const groups = groupsOf([hidden, reversed, outside], "roles");
  assert.deepEqual(
    groups.map((group) => group.title),
    ["Library", "Archive", "Оценка скрыта", "Вне оценки"],
  );
});

test("address and both filters work together, including a second product", () => {
  const view = selectionOf({ group: "leads", lead: "l", product: "2" });
  assert.equal(peopleHref(view), "/admin/people?group=leads&lead=l&product=2");
  assert.deepEqual(filtered(rows, view), [first]);
  assert.deepEqual(filtered(rows, { ...view, lead: "none" }), []);
  assert.deepEqual(filtered(rows, { ...view, product: "none" }), []);
  assert.equal(peopleHref(selectionOf({ group: ["leads"] })), "/admin/people");
});

test("the folded filters name what is chosen", () => {
  const view = selectionOf({});
  const leads = new Map([["l", "Лид Первый"]]);
  const products = new Map([["2", "Вектор"]]);
  const names = { leads, products };
  assert.deepEqual(chosenNames(view, names), []);
  assert.deepEqual(chosenNames({ ...view, lead: "l" }, names), ["Лид Первый"]);
  assert.deepEqual(chosenNames({ ...view, lead: "l", product: "2" }, names), [
    "Лид Первый",
    "Вектор",
  ]);
  assert.deepEqual(chosenNames({ ...view, product: "gone" }, names), ["нет в списке"]);
});

test("a part of the name finds the person, whatever the case and the letter ё", () => {
  const people = [{ ...first, name: "Анна Берёзова" }, first];
  const find = (words: string) => filtered(people, selectionOf({ find: words })).length;
  assert.equal(find(" БЕРЕЗ "), 1);
  assert.equal(find("берёз"), 1);
  assert.equal(find("нет такого"), 0);
  assert.equal(peopleHref(selectionOf({ find: "anna" })), "/admin/people?find=anna");
});

test("the one line of a phone names the level, whom the rating waits for, or why there is none", () => {
  const line = (part: Partial<PeopleListRow>) => phoneLine({ ...first, ...part }).text;
  const none = { roles: [], assessed: null, reviewId: null, state: "none" } as const;
  const [role] = first.roles;
  assert.ok(role);
  const reason = "ждёт оценки лида";
  const waiting = { assessed: false, roles: [{ ...role, level: null, reason }] };
  assert.equal(line({}), "Senior · Library");
  assert.equal(line({ isAdmin: true }), "администратор · Senior · Library");
  assert.equal(line({ ...none, isAdmin: true }), "администратор · вне оценки");
  assert.equal(phoneLine({ ...first, ...none, isAdmin: true }, true).text, "администратор");
  assert.equal(line(none), "вне оценки");
  assert.equal(line({ ...none, state: "hidden" }), "оценка скрыта");
  const secret = { ...none, assessed: false, state: "hidden" } as const;
  assert.deepEqual(phoneLine({ ...first, ...secret }), { text: "оценка скрыта", isWaiting: false });
  assert.deepEqual(phoneLine({ ...first, ...waiting }), { text: reason, isWaiting: true });
  const pendingReason = "самооценка в работе";
  assert.equal(line({ assessed: false, roles: [], pendingReason }), pendingReason);
  assert.equal(line({ assessed: false, roles: [] }), "ждёт оценки");
  assert.equal(line({ assessed: false, roles: [], isClosed: true }), "нет оценки");
  assert.equal(phoneLine(first).isWaiting, false);
  const partly = { ...role, reason: "Не все навыки оценены" };
  assert.equal(line({ roles: [partly] }), "Senior · Library · не всё оценено");
  assert.equal(phoneLine({ ...first, roles: [partly] }, true).text, "Senior · не всё оценено");
  assert.equal(line({ roles: [{ ...partly, level: null }] }), "Library · не всё оценено");
  assert.equal(line({ roles: [{ ...role, level: null }] }), "без уровня · Library");
});

test("the head counts a finished person even where a role of theirs has no level", () => {
  const partial = first.roles.map((role) => ({ ...role, level: null, points: null }));
  const reason = "Не все навыки оценены";
  const finished = { ...first, roles: partial.map((role) => ({ ...role, reason })) };
  assert.equal(countText([finished]), "Оценён 1 из 1");
});

test("the head excludes people outside the assessment", () => {
  assert.equal(countText([{ ...first, assessed: null }]), "Оценены 0 из 0");
  assert.equal(countText(Array.from({ length: 21 }, () => first)), "Оценён 21 из 21");
  assert.equal(countText([first, first]), "Оценены 2 из 2");
});

test("the number of additional roles uses the right case", () => {
  assert.deepEqual(
    [1, 4, 5, 11, 21].map((count) => moreRoles(count)),
    ["ещё 1 роль", "ещё 4 роли", "ещё 5 ролей", "ещё 11 ролей", "ещё 21 роль"],
  );
});

test("a closed assessment awaits nobody in the words of a person", () => {
  const [open, closed] = [{ isClosed: false }, { isClosed: true }];
  assert.deepEqual([sideWord(true, closed), sideWord(false, closed)], ["есть", "нет"]);
  assert.deepEqual([sideWord(true, open), sideWord(false, open)], ["есть", "ждём"]);
  assert.deepEqual([notRated(closed), notYet("нет", closed)], ["нет оценки", "нет"]);
  assert.deepEqual([notRated(open), notYet("нет", open)], ["ждёт оценки", "ещё нет"]);
});
