import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PeopleListRow } from "../../contract/people.ts";
import { RATING_MODE } from "../../contract/rating-mode.ts";
import { countText } from "../people/grouping.ts";
import { countedRows, memberWay, waitingFirst } from "./dashboard-model.ts";
import { closingAsk, unratedPeople, waitingPeople } from "./waiting-people.ts";

function row(over: Partial<PeopleListRow>): PeopleListRow {
  return {
    personId: "anna",
    name: "Анна",
    isFemale: true,
    jobTitle: null,
    grade: null,
    products: [],
    team: null,
    role: null,
    lead: null,
    roles: [],
    reviewId: "review",
    assessed: false,
    isLeadSent: false,
    canRate: true,
    isIssued: false,
    state: "none",
    ...over,
  } as PeopleListRow;
}

test("a press on a person without a rating opens the sheet to rate them in place of the lead", () => {
  assert.deepEqual(memberWay(row({}), "nina"), {
    href: "/admin/person/anna/rate",
    action: "Оценить",
  });
});

test("a rated person opens in the analysis", () => {
  assert.deepEqual(memberWay(row({ assessed: true }), "nina"), {
    href: "/admin/analysis?review=review",
    action: "Анализ",
  });
});

test("a person outside the assessment has only the card", () => {
  assert.deepEqual(memberWay(row({ reviewId: null, assessed: null }), "nina"), {
    href: "/admin/person/anna",
    action: "Карточка",
  });
});

test("a person rated by themselves alone and not yet rated opens the card", () => {
  const alone = row({ ratingMode: RATING_MODE.selfOnly, canRate: false });
  assert.deepEqual(memberWay(alone, "nina"), {
    href: "/admin/person/anna",
    action: "Карточка",
  });
});

test("the assigned reviewer who has not answered everything opens the sheet of the reviewer", () => {
  const hidden = row({ reviewId: null, assessed: null, canRate: null, state: "hidden" });
  assert.deepEqual(memberWay(hidden, "nina"), {
    href: "/group/person/anna",
    action: "Оценить",
  });
});

test("where nothing is left to rate the analysis opens, a number missing or not", () => {
  for (const over of [{ canRate: false }, { isIssued: true }]) {
    assert.deepEqual(memberWay(row(over), "nina"), {
      href: "/admin/analysis?review=review",
      action: "Анализ",
    });
  }
});

test("the own row of the viewer never offers to rate oneself", () => {
  assert.equal(memberWay(row({ state: "hidden", assessed: null }), "anna").action, "Карточка");
});

test("the own person of the viewer counts as not rated yet, the others keep their state", () => {
  const rows = [
    row({ reviewId: null, assessed: null, state: "hidden" }),
    row({ assessed: true }),
    row({ reviewId: null, assessed: null }),
  ];
  assert.deepEqual(
    countedRows(rows, "nina").map(({ assessed }) => assessed),
    [false, true, null],
  );
});

test("an issued result without a number for a main skill counts as rated", () => {
  const issued = row({ isIssued: true });
  // The reviewer has finished but the self-rating is still missing.
  const silent = row({ personId: "two", canRate: false });
  const counted = countedRows([issued, silent], "nina");
  assert.equal(countText(counted), "Оценён 1 из 2");
  assert.deepEqual(
    counted.map(({ assessed }) => assessed),
    [true, false],
  );
  assert.equal(memberWay(required(counted[0]), "nina").action, "Анализ");
});

test("the people still without a rating stand first, the rest keep their order", () => {
  const rows = [
    row({ personId: "one", assessed: true }),
    row({ personId: "two" }),
    row({ personId: "three", assessed: true }),
  ];
  assert.deepEqual(
    waitingFirst(rows, "nina").map(({ personId }) => personId),
    ["two", "one", "three"],
  );
});

test("a team lead outside assessment comes after rated and waiting people", () => {
  const lead = row({ personId: "nina", team: "Сервисы", reviewId: null, assessed: null });
  const rated = row({ assessed: true });
  const waiting = row({ personId: "two" });
  assert.deepEqual(waitingFirst([lead, rated, waiting], "nina"), [waiting, rated, lead]);
});

test("the closing question counts hidden reports and excludes the viewer and issued results", () => {
  const rows = [
    row({ personId: "nina", state: "hidden", reviewId: null, assessed: null }),
    row({ personId: "lead", state: "hidden", reviewId: null, assessed: null, canRate: null }),
    row({ personId: "issued", isIssued: true }),
    // The reviewer has answered everything without a number: nothing to press, and still no rating.
    row({ personId: "silent", canRate: false }),
  ];
  assert.deepEqual(
    unratedPeople(rows, "nina").map((item) => item.personId),
    ["lead", "silent"],
  );
  assert.equal(countText(countedRows(rows, "nina")), "Оценён 1 из 3");
  assert.deepEqual(
    waitingPeople(rows, "nina").map((item) => item.personId),
    ["lead"],
  );
});

test("at most five names appear ahead of the irreversible action", () => {
  const names = ["Анна", "Олег", "Иван", "Денис", "Ольга"];
  const question = "Ответы больше нельзя будет изменить. Продолжить?";
  assert.deepEqual(closingAsk([]), { question, note: "" });
  assert.deepEqual(closingAsk(names), {
    question,
    note: `Ещё не оценены: ${names.join(", ")}.`,
  });
  assert.deepEqual(closingAsk([...names, "Пётр", "Нина"]), {
    question,
    note: `Ещё не оценены: ${names.join(", ")} и ещё 2.`,
  });
});
