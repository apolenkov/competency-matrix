import assert from "node:assert/strict";
import test from "node:test";

import type { AdminRights } from "../../contract/person.ts";
import {
  isRightsAsked,
  isShownAdmin,
  pickRights,
  rightsAsk,
  rightsNote,
  takenNote,
  takenRights,
} from "./rights-pick.ts";

const NO: AdminRights = { isAdmin: false, changes: 0, signInNeed: "none" };
const YES: AdminRights = { isAdmin: true, changes: 1, signInNeed: "none" };

test("an untouched choice follows the card and asks nothing", () => {
  assert.equal(isShownAdmin(YES, null), true);
  assert.equal(isRightsAsked(YES, null), false);
});

test("a choice is asked about, and the way back to the card is no choice", () => {
  const pick = pickRights(NO, true);
  assert.equal(isShownAdmin(NO, pick), true);
  assert.equal(isRightsAsked(NO, pick), true);
  assert.equal(pickRights(NO, false), null);
});

test("an accepted choice stays shown until the card brings fresh rights, then follows them", () => {
  const taken = takenRights(NO, true);
  assert.equal(isShownAdmin(NO, taken), true);
  assert.equal(isRightsAsked(NO, taken), false);
  assert.equal(isShownAdmin({ ...NO, changes: 2 }, taken), false);
});

test("an accepted choice is told in words until somebody changes the rights again", () => {
  assert.equal(takenNote(NO, null), "");
  assert.equal(takenNote(NO, pickRights(NO, true)), "");
  const given = takenRights(NO, true);
  assert.equal(takenNote(NO, given), "Права администратора даны");
  assert.equal(takenNote(YES, given), "Права администратора даны");
  assert.equal(takenNote({ ...NO, changes: 2 }, given), "");
  assert.equal(takenNote(YES, takenRights(YES, false)), "Права администратора сняты");
});

test("a question over rights that have changed under the form is gone", () => {
  const pick = pickRights(NO, true);
  assert.equal(isRightsAsked({ ...NO, changes: 2 }, pick), false);
  assert.equal(isShownAdmin({ ...NO, changes: 2 }, pick), false);
});

test("the question tells who gains or loses what", () => {
  const give = rightsAsk("Анна Берёзова", true, "none");
  assert.equal(give.question, "Анна Берёзова станет администратором?");
  assert.match(give.note, /^Сможет /u);
  const take = rightsAsk("Анна Берёзова", false, "link");
  assert.equal(take.question, "Анна Берёзова перестанет быть администратором?");
  assert.match(take.note, /^Закроются /u);
  assert.doesNotMatch(take.note, /Войти пока нельзя/u);
});

test("whoever cannot sign in yet is told what comes next, before and after the rights are given", () => {
  assert.match(rightsAsk("Анна Берёзова", true, "emailAndLink").note, /заполните почту.*ссылку/iu);
  assert.equal(rightsNote(YES), "");
  assert.equal(rightsNote({ ...NO, signInNeed: "link" }), "");
  assert.match(rightsNote({ ...YES, signInNeed: "link" }), /«Ссылка для входа»/u);
  assert.doesNotMatch(rightsNote({ ...YES, signInNeed: "email" }), /ссылк/iu);
});
