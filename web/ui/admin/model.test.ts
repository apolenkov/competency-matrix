import assert from "node:assert/strict";
import test from "node:test";

import type { AdminRow, AdminSheet } from "../../contract/admin.ts";
import type { Threshold } from "../../contract/result.ts";
import type { TalkSheet } from "../../contract/talk.ts";
import {
  type AgreementFilter,
  agreementLine,
  axisLevels,
  byAgreement,
  byVerdict,
  canActInTalk,
  canBeginAction,
  emptyAnalysisStep,
  emptyTeamStep,
  FIRST_ORDER,
  formatPoints,
  foundPeople,
  gradeCall,
  hrGrade,
  isActionBusy,
  isDealShown,
  levelZones,
  nextOrder,
  ofPersonWord,
  otherLeadNote,
  personWord,
  productLine,
  resolveSelected,
  scalePct,
  scoreParts,
  sortedPeople,
  type TalkAccess,
  teamNameOf,
  VERDICT_MARK,
  VERDICT_SHORT,
  type VerdictFilter,
} from "./model.ts";
import {
  freeReviewers,
  memberIdsOf,
  nameOfPerson,
  reviewerItems,
  reviewerTag,
  roleOfPerson,
} from "./team-model.ts";

function row(over: Partial<AdminRow> = {}): AdminRow {
  return {
    reviewId: "r1",
    name: "Анна Берёзова",
    roleName: "Каталогизатор",
    assignedLevel: "Middle",
    stage: "filling",
    filled: { done: 3, total: 10 },
    lastMove: "",
    points: null,
    level: null,
    isPreliminary: false,
    isRead: false,
    personId: "anna",
    grade: null,
    gradeLevel: null,
    reviewer: null,
    isSelfOnly: false,
    hasMainMarks: false,
    otherLead: null,
    differences: null,
    verdict: null,
    ...over,
  };
}

const thresholds: readonly Threshold[] = [
  { level: "Junior", from: 0 },
  { level: "Middle", from: 400 },
  { level: "Senior", from: 700 },
  { level: "Senior+", from: 850 },
];

test("numbers and words of the screens", () => {
  assert.equal(formatPoints(471.34), "471,3");
  assert.equal(formatPoints(0), "0,0");
  assert.equal(personWord(1), "человек");
  assert.equal(personWord(2), "человека");
  assert.equal(personWord(5), "человек");
});

test("only visible scores show product seniority under the roles", () => {
  const seniorProducts = ["Book search", "Book desk"];
  assert.equal(productLine(row({ seniorProducts })), "");
  assert.equal(productLine(row({ points: 500, seniorProducts: [] })), "");
  assert.equal(
    productLine(row({ points: 0, seniorProducts })),
    "Продуктовый сеньор: Book search, Book desk",
  );
});

function talk(canIssue: boolean, isClosed: boolean): TalkAccess {
  return { kind: "open", sheet: { canIssue } as TalkSheet, isClosed };
}

test("the talk of a closed assessment is only read", () => {
  assert.equal(canActInTalk(talk(true, false)), true);
  assert.equal(canActInTalk(talk(false, true)), false);
  assert.equal(canActInTalk({ kind: "unavailable" }), false);
});

test("a closed assessment calls a result issued only where it was", () => {
  assert.equal(isDealShown(talk(false, false), "issued"), true);
  assert.equal(isDealShown(talk(true, false), "reconsidering"), false);
  assert.equal(isDealShown(talk(false, true), "issued"), true);
  assert.equal(isDealShown(talk(false, true), "talking"), false);
  assert.equal(isDealShown({ kind: "unavailable" }, "issued"), false);
});

test("the analysis finds people by review and names their teams", () => {
  const anna = row({ reviewId: "r1", personId: "anna", name: "Анна", stage: "issued" });
  const boris = row({ reviewId: "r2", personId: "boris", name: "Борис", stage: null });
  const very = row({ reviewId: "r3", personId: "very", name: "Вера", stage: "talking" });
  const sheet = {
    period: { id: "p1", title: "Декабрь 2026" },
    closedOn: null,
    thresholds: [],
    people: [anna, boris, very],
    reviewers: [],
    teams: [
      { id: "t1", name: "Платформа", leadId: "very", memberIds: ["anna"] },
      { id: "t2", name: "Сервисы", leadId: null, memberIds: [] },
    ],
    topics: { people: [], rows: [] },
  } satisfies AdminSheet;
  assert.equal(teamNameOf(sheet.teams, "very"), "Платформа");
  assert.equal(teamNameOf(sheet.teams, "boris"), "Без команды");
  assert.equal(resolveSelected(sheet.people, "r2")?.reviewId, "r2");
  assert.equal(resolveSelected(sheet.people, "missing"), undefined);
  assert.equal(resolveSelected(sheet.people, undefined), undefined);
  assert.equal(resolveSelected(sheet.people, ""), undefined);
});

function idsOf(rows: readonly AdminRow[]): string {
  return rows.map(({ reviewId }) => reviewId).join("");
}

test("the list of the analysis is one, ordered by points or differences and searched", () => {
  const people = [
    row({ reviewId: "a", name: "Анна", points: 500, differences: 1 }),
    row({ reviewId: "b", name: "Борис", points: null, differences: null }),
    row({ reviewId: "v", name: "Вера", points: 700, differences: 0, roleName: "Библиотекарь" }),
  ];
  const down = nextOrder({ by: "differences", isAscending: false }, "points");
  const up = nextOrder(down, "points");
  const byDifferences = nextOrder(down, "differences");
  const orders = [down, up, byDifferences].map((order) => sortedPeople(people, order));
  assert.deepEqual(
    orders.map((rows) => idsOf(rows)),
    ["vab", "avb", "avb"],
  );
  assert.deepEqual(
    foundPeople(people, " библио ").map(({ name }) => name),
    ["Вера"],
  );
});

test("search finds a second matching role", () => {
  const match = {
    roleName: "Архивист",
    level: "Senior",
    percentage: 85,
    levelReason: null,
    meetsMinimum: true,
  };
  const person = row({ matches: [match] });
  assert.deepEqual(foundPeople([person], "архив"), [person]);
});

test("the grade against the skills picks whom the list shows", () => {
  const people = [
    row({ reviewId: "a", verdict: "below" }),
    row({ reviewId: "b", verdict: null }),
    row({ reviewId: "v", verdict: "match" }),
  ];
  const shown: readonly VerdictFilter[] = [null, "below", "none"];
  assert.deepEqual(
    shown.map((filter) => idsOf(byVerdict(people, filter))),
    ["abv", "a", "b"],
  );
});

test("only a missing score is not ready, even with no grade or zero points", () => {
  const people = [
    row({ reviewId: "a", verdict: "below", stage: "talking", points: 0 }),
    row({ reviewId: "b", verdict: null, stage: null }),
    row({ reviewId: "v", verdict: "match", stage: "issued", points: 700 }),
    row({ reviewId: "g", verdict: null, stage: "reconsidering", points: 560 }),
    row({ reviewId: "z", verdict: null, stage: "talking", points: 0 }),
  ];
  const filters: readonly AgreementFilter[] = ["all", "gap", "match", "none"];
  assert.deepEqual(
    filters.map((filter) => idsOf(byAgreement(people, filter))),
    ["abvgz", "a", "v", "b"],
  );
});

test("the verdict column stands the disagreements first, both by default and on a turn", () => {
  const people = [
    row({ reviewId: "s", name: "Соня", verdict: null, points: 950 }),
    row({ reviewId: "m", name: "Марк", verdict: "match", points: 800 }),
    row({ reviewId: "a", name: "Анна", verdict: "above", points: 900 }),
    row({ reviewId: "b", name: "Борис", verdict: "below", points: 300 }),
    row({ reviewId: "d", name: "Дина", verdict: "below", points: 400 }),
  ];
  assert.deepEqual(FIRST_ORDER, { by: "verdict", isAscending: false });
  // Inside a rank the larger points stand on top; the silent ones wait at the bottom.
  assert.deepEqual(idsOf(sortedPeople(people, FIRST_ORDER)), "dbams");
  // A turn sends the silent ones to the top and inside a rank puts the smaller points on top.
  const turned = sortedPeople(people, nextOrder(FIRST_ORDER, "verdict"));
  assert.deepEqual(idsOf(turned), "smabd");
});

test("the call names what to do and proves it with the score and the bound of the level", () => {
  const zones = levelZones([
    { level: "Junior", from: 0 },
    { level: "Middle", from: 400 },
    { level: "Senior", from: 650 },
  ]);
  const person = {
    points: 506.7,
    level: "Middle",
    grade: "Junior",
    gradeLevel: "Junior",
    hasMainMarks: true,
  };
  assert.equal(
    gradeCall(row({ ...person, verdict: "above", hasMainMarks: false }), zones, false),
    null,
  );
  assert.deepEqual(gradeCall(row({ ...person, verdict: "above" }), zones, false), {
    title: "Навыки выше грейда, пересмотрите грейд",
    proof: "Грейд Junior, по навыкам Middle. Балл 506,7, Middle начинается с 400.",
  });
  const lower = { ...person, grade: "Senior", gradeLevel: "Senior" };
  assert.deepEqual(gradeCall(row({ ...lower, verdict: "below" }), zones, false), {
    title: "Навыки ниже грейда, пересмотрите грейд",
    proof: "Грейд Senior, по навыкам Middle. Балл 506,7, Senior начинается с 650.",
  });
  assert.equal(gradeCall(row({ ...person, points: null, verdict: null }), zones, false), null);
});

test("the head line names the grade against the skills in one line", () => {
  assert.equal(agreementLine(row({ points: null }), false), "");
  assert.equal(
    agreementLine(row({ points: 800, verdict: null, isLevelMissing: true }), true),
    "Не удалось найти уровень грейда в шкале этой оценки.",
  );
  assert.equal(agreementLine(row({ points: 471.3, level: null }), false), "Балл посчитан: 471,3");
  assert.equal(
    agreementLine(
      row({ points: 800, level: "Senior", grade: "6", gradeLevel: "Senior", verdict: "match" }),
      false,
    ),
    "Грейд и навыки совпали: Senior",
  );
  assert.equal(
    agreementLine(row({ points: 800, level: "Senior", grade: null, verdict: "above" }), false),
    "По навыкам: Senior",
  );
  assert.equal(
    agreementLine(
      row({ points: 300, level: "Middle", grade: "7", gradeLevel: "Senior", verdict: "below" }),
      false,
    ),
    "Грейд 7, по навыкам Middle",
  );
});

test("a closed assessment signs the grade as the one of today", () => {
  assert.deepEqual(
    [hrGrade("Junior", false), hrGrade("Junior", true)],
    ["Грейд HR · Junior", "Грейд HR сейчас · Junior"],
  );
  const zones = levelZones([{ level: "Junior", from: 0 }]);
  const same = { points: 300, level: "Junior", grade: "Junior", hasMainMarks: true };
  const match = row({ ...same, gradeLevel: "Junior", verdict: "match" });
  assert.equal(
    gradeCall(match, zones, true)?.proof,
    "Грейд HR сейчас · Junior. Балл 300,0, Junior начинается с 0.",
  );
  assert.equal(gradeCall(match, zones, false)?.proof, "Балл 300,0, Junior начинается с 0.");
  const above = row({ ...same, grade: "Стажёр", verdict: "above" });
  assert.equal(
    gradeCall(above, zones, true)?.proof,
    "Грейд HR сейчас · Стажёр, по навыкам Junior. Балл 300,0, Junior начинается с 0.",
  );
  assert.equal(agreementLine(above, true), "Грейд HR сейчас · Стажёр, по навыкам Junior");
});

test("an action waits for its run and for fresh data", () => {
  assert.equal(isActionBusy(false, false), false);
  assert.equal(isActionBusy(true, false), true);
  assert.equal(isActionBusy(false, true), true);
  assert.equal(canBeginAction(false), true);
  assert.equal(canBeginAction(true), false);
});

test("the score scale follows the thresholds", () => {
  const parts = scoreParts(471.3, thresholds);
  assert.deepEqual(
    parts.map(({ from, to }) => [from, to]),
    [
      [0, 400],
      [400, 700],
      [700, 850],
      [850, 1000],
    ],
  );
  assert.deepEqual(
    parts.map(({ width }) => width),
    [40, 30, 15, 15],
  );
  assert.equal(parts[0]?.fill, 1);
  assert.ok(Math.abs((parts[1]?.fill ?? 0) - 71.3 / 300) < 1e-9);
  assert.equal(parts[2]?.fill, 0);
  assert.equal(scoreParts(100, []).length, 1);
});

test("the level zones cut the whole scale, the empty one none of it", () => {
  assert.deepEqual(
    levelZones(thresholds).map(({ level, from, to }) => [level, from, to]),
    [
      ["Junior", 0, 400],
      ["Middle", 400, 700],
      ["Senior", 700, 850],
      ["Senior+", 850, 1000],
    ],
  );
  assert.deepEqual(levelZones([{ level: "Only", from: 0 }]), [
    { level: "Only", from: 0, to: 1000 },
  ]);
  assert.deepEqual(levelZones([]), []);
  assert.equal(scalePct(0), 0);
  assert.equal(scalePct(1000), 100);
  assert.equal(scalePct(471.5), 47.15);
});

test("team helpers know members, free people and choice notes", () => {
  const team = { id: "t1", name: "Платформа", leadId: "v", memberIds: ["a"] };
  const other = { id: "t2", name: "Сервисы", leadId: null, memberIds: [] };
  const people = [
    { personId: "a", name: "Анна", roleName: "Каталогизатор" },
    { personId: "v", name: "Виктор", roleName: "Лид" },
  ];
  const reviewers = [
    { personId: "a", name: "Анна", isAdmin: false, load: 1 },
    { personId: "v", name: "Виктор", isAdmin: false, load: 2 },
    { personId: "n", name: "Нина", isAdmin: true, load: 0 },
  ];
  assert.deepEqual(memberIdsOf(team), ["v", "a"]);
  assert.deepEqual(
    freeReviewers(reviewers, [team, other]).map(({ personId }) => personId),
    ["n"],
  );
  assert.equal(nameOfPerson("a", people, reviewers), "Анна");
  assert.equal(roleOfPerson("n", people, reviewers), "Администратор");
  assert.equal(roleOfPerson("a", people, reviewers), "Каталогизатор");
  assert.equal(reviewerTag(team, "v"), "лид команды");
  assert.equal(reviewerTag(team, "a"), "проверяет не лид команды");
  assert.equal(reviewerItems(reviewers, team.leadId)[0]?.note, "проверяет 1 человека");
  assert.equal(reviewerItems(reviewers, team.leadId)[1]?.note, "лид команды");
  assert.deepEqual(
    reviewerItems(reviewers, team.leadId, "a").map(({ value }) => value),
    ["v", "n"],
  );
});

test("the verdict column names each verdict shortly and paints it", () => {
  assert.equal(VERDICT_SHORT.below, "грейд выше");
  assert.equal(VERDICT_SHORT.above, "навыки выше");
  assert.equal(VERDICT_SHORT.match, "совпало");
  assert.equal(VERDICT_MARK.below, "w");
  assert.equal(VERDICT_MARK.above, "w");
  assert.equal(VERDICT_MARK.match, "g");
});

test("the word after «у» stands in the genitive", () => {
  const words = [1, 2, 5, 11, 21, 22].map((count) => ofPersonWord(count));
  assert.deepEqual(words, ["человека", "человек", "человек", "человек", "человека", "человек"]);
});

test("the note of another lead names the team and its lead", () => {
  assert.equal(
    otherLeadNote({ teamName: "Сервисы", leadName: "Нина Полевая" }),
    "Проверяющий закреплён на эту оценку. Лид команды «Сервисы» — Нина Полевая",
  );
});

test("a narrow scale names the own level and the next one that fits beside it", () => {
  const zones = levelZones([
    { level: "Low", from: 0 },
    { level: "Mid", from: 400 },
    { level: "High", from: 700 },
    { level: "Top", from: 800 },
  ]);
  const names = (own: string): readonly string[] =>
    axisLevels(zones, own).map(({ level }) => level);
  assert.deepEqual(names("Mid"), ["Mid", "High"]);
  assert.deepEqual(names("High"), ["High"]);
  assert.deepEqual(names("Top"), ["Top"]);
  assert.deepEqual(axisLevels([], "Mid"), []);
});

test("each empty place names what happened and offers the next step", () => {
  assert.deepEqual(emptyAnalysisStep({ id: "p", title: "" }), {
    note: "Людей для анализа пока нет.",
    label: "Добавить людей в команды",
    href: "/admin/teams",
  });
  assert.deepEqual(emptyAnalysisStep(null), {
    note: "Сейчас оценки не собирают.",
    label: "Начать новую оценку",
    href: "/admin",
  });
  assert.deepEqual(emptyTeamStep(), {
    note: "Пока никого. Людей в команды добавляет администратор.",
    label: "Моя самооценка",
    href: "/my/rating",
  });
});
