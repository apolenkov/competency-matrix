// The list of people, the new person, the grade against the skills and the filters of the journal screen.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { LEVEL_NAMES } from "../../../src/logic/unified-model.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { journalEntries } from "../admin/journal.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { personCard } from "../person/card-view.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  LEAD,
  person,
  refusal,
  reviewOf,
  TALKING,
  training,
  WAITING,
  watched,
} from "../review/blind.fixtures.ts";
import { createPerson, peopleList } from "./people-list.ts";

const NEW_PERSON = "Проба Каменец";
const GRADE = "Выдуманный грейд";
const JOB = "Выдуманная должность";

async function sheetRowOf(client: Awaited<ReturnType<typeof training>>, personId: string) {
  const { people } = await adminSheet(client, ADMIN, "read");
  return required(people.find((row) => row.personId === personId));
}

async function rowOf(client: Awaited<ReturnType<typeof training>>, personId: string) {
  const { rows } = await peopleList(client, ADMIN);
  return rows.find((row) => row.personId === personId);
}

test("the list names every person and calls their state in the same three words", async (t) => {
  const client = await training(t);
  const list = await peopleList(client, ADMIN);
  assert.ok(list.rows.length > 1, "the training base is not empty");
  const names = list.rows.map(({ name }) => name);
  assert.deepEqual(
    names,
    [...names].toSorted((a, b) => a.localeCompare(b, "ru")),
  );
  const states = Object.fromEntries(list.rows.map((row) => [row.personId, row.state] as const));
  assert.equal(states[FILLING], "none");
  const drafts = list.rows.filter(({ draft }) => draft !== null).map(({ personId }) => personId);
  assert.deepEqual(drafts, [FILLING], "whoever has filled a part is not told as not started");
  assert.equal(states[WAITING], "sent");
  assert.equal(states[TALKING], "rated");
});

test("a person of one name appears in the list without a team and empty in the rest", async (t) => {
  const client = await training(t);
  assert.equal(await refusal(createPerson(client, ADMIN, { name: "  " })), "Введите имя");
  await createPerson(client, ADMIN, { name: ` ${NEW_PERSON} ` });
  const row = await rowOf(client, await personIdOf(client));
  assert.ok(row !== undefined, "the new person stands in the list");
  assert.deepEqual([row.name, row.team, row.state, row.role], [NEW_PERSON, null, "none", null]);
});

async function personIdOf(client: Awaited<ReturnType<typeof training>>) {
  const person = await client.person.findFirstOrThrow({ where: { name: NEW_PERSON } });
  return person.id;
}

test("only an administrator sees the list of people and the grade against the skills", async (t) => {
  const client = await training(t);
  const closed = "Это доступно только администратору";
  for (const viewer of [LEAD, person(TALKING)]) {
    assert.equal(await refusal(peopleList(client, viewer)), closed);
    assert.equal(await refusal(adminSheet(client, viewer, "read")), closed);
  }
});

test("a grade against the skills sets the verdict of the analysis", async (t) => {
  const client = await training(t);
  const job = await client.jobTitle.create({ data: { name: JOB, position: 1 } });
  await client.person.update({ where: { id: TALKING }, data: { jobTitleId: job.id } });
  const talked = await sheetRowOf(client, TALKING);
  assert.ok(talked.level !== null, "the talk shows a level");
  const review = await client.review.findFirstOrThrow({
    where: { personId: TALKING },
    include: { period: true },
  });
  const names = (review.period.catalog as { readonly levelNames?: readonly string[] }).levelNames;
  const highest = required((names ?? LEVEL_NAMES)[(names ?? LEVEL_NAMES).length - 1], "уровень");
  const level = await client.level.create({ data: { name: highest, fromPoints: 900 } });
  const grade = await client.grade.create({
    data: { name: GRADE, expectedLevelId: level.id, position: 1 },
  });
  await client.person.update({ where: { id: TALKING }, data: { gradeId: grade.id } });
  const listed = await rowOf(client, TALKING);
  assert.deepEqual([listed?.jobTitle, listed?.grade], [JOB, GRADE]);
  const row = await sheetRowOf(client, TALKING);
  assert.equal(row.verdict, row.level === highest ? "match" : "below");
});

test("moving a dictionary threshold cannot change the comparison of the period", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  await client.rating.updateMany({ where: { reviewId }, data: { value: 2 } });
  const level = await client.level.create({ data: { name: "Middle", fromPoints: 400 } });
  const grade = await client.grade.create({
    data: { name: GRADE, expectedLevelId: level.id, position: 1 },
  });
  await client.person.update({ where: { id: TALKING }, data: { gradeId: grade.id } });
  const before = await sheetRowOf(client, TALKING);
  assert.deepEqual([before.level, before.verdict], ["Middle", "match"]);
  await client.level.update({ where: { id: level.id }, data: { fromPoints: 350 } });
  const after = await sheetRowOf(client, TALKING);
  assert.deepEqual([after.gradeLevel, after.verdict], ["Middle", "match"]);
});

test("the journal screen filters by person and by action", async (t) => {
  const client = await training(t);
  await createPerson(client, ADMIN, { name: NEW_PERSON });
  const id = await personIdOf(client);
  const all = await journalEntries(client, ADMIN, {});
  assert.ok(all.length > 0);
  const byPerson = await journalEntries(client, ADMIN, { personId: id });
  assert.ok(byPerson.length > 0, "the change of the new person names them");
  assert.ok(byPerson.every(({ who, what }) => who !== "" && what !== ""));
  const byAction = await journalEntries(client, ADMIN, {
    personId: id,
    action: "изменён человек",
  });
  assert.equal(byAction.length, 1);
  assert.ok(byAction[0]?.what.includes(NEW_PERSON));
  const nothing = await journalEntries(client, ADMIN, { action: "несуществующее действие" });
  assert.deepEqual(nothing, []);
});

test("the own row of an assessed administrator carries no verdict and reads no rating", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const spy = watched(client);
  const viewer = person(TALKING, { isAdmin: true });
  const { people } = await adminSheet(spy.client, viewer, "read");
  const own = required(people.find((row) => row.personId === TALKING));
  assert.deepEqual([own.level, own.verdict, own.differences, own.roleName], [null, null, null, ""]);
  const reads = spy.calls.filter(({ model }) => model === "Rating");
  const ofOwn = reads.filter(
    ({ operation, args }) => operation === "findMany" && JSON.stringify(args).includes(reviewId),
  );
  assert.ok(reads.length > 0, "the ratings of the others are read");
  // The one read left is how far the sheet is filled: it takes no value and no note.
  assert.ok(ofOwn.every(({ args }) => !/"(?:value|note)":true/u.test(JSON.stringify(args))));
  const seen = await sheetRowOf(client, TALKING);
  assert.notEqual(seen.level, null);
});

test("a tech lead with administrator rights learns nothing of a person they have not rated", async (t) => {
  const client = await training(t);
  const { people } = await adminSheet(client, ADMIN_LEAD, "read");
  const row = required(people.find(({ personId }) => personId === WAITING));
  assert.deepEqual([row.level, row.verdict, row.differences], [null, null, null]);
});

test("the analysis names the role of the period and renamed levels as the course and the card do", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const { view, options } = await personCard(client, ADMIN, TALKING);
  const analysis = await ratingsView(client, ADMIN, reviewId);
  const scores = analysis.roleScores;
  const named = scores.find((score) => score.level !== null && score.roleName !== view.role);
  const manualRole = required(named?.roleName);
  assert.ok(options.roles.includes(manualRole));
  const [level] = await client.level.findMany({ orderBy: { fromPoints: "asc" }, take: 1 });
  const grade = await client.grade.create({
    data: { name: GRADE, expectedLevelId: required(level).id, position: 1 },
  });
  await client.person.update({
    where: { id: TALKING },
    data: { manualRole, gradeId: grade.id },
  });
  const same = async () => {
    const card = await personCard(client, ADMIN, TALKING);
    const row = await sheetRowOf(client, TALKING);
    const listed = await rowOf(client, TALKING);
    const analysis = await ratingsView(client, ADMIN, reviewId);
    const scored = required(analysis.roleScores.find(({ roleName }) => roleName === row.roleName));
    assert.equal(listed?.role, card.view.role);
    assert.equal(row.roleName, card.view.role, "the analysis names the role the card names");
    assert.equal(scored.level, row.level, "the analysis and the course name one level");
    return row;
  };
  const before = await same();
  assert.notEqual(before.verdict, null, "the grade check has both levels to compare");
  assert.equal(before.roleName, view.role, "a role named now is the one of the next period");
  const changed = await personCard(client, ADMIN, TALKING);
  assert.equal(changed.view.manualRole, manualRole);
  const levels = await client.level.findMany();
  for (const each of levels) {
    const name = `${each.name} новый`;
    await client.level.update({ where: { id: each.id }, data: { name } });
  }
  const after = await same();
  assert.equal(after.verdict, null, "the renamed level is outside the period scale");
  assert.equal(after.isLevelMissing, true);
});

test("a period with its own names of the levels keeps them in the level and the verdict", async (t) => {
  const client = await training(t);
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  const catalog = period.catalog as Record<string, unknown>;
  const levelNames = ["Первый", "Второй", "Третий", "Четвёртый"];
  await client.period.update({
    where: { id: period.id },
    data: { catalog: { ...catalog, levelNames } },
  });
  const row = await sheetRowOf(client, TALKING);
  assert.ok(levelNames.includes(row.level ?? ""));
  const { roleScores } = await ratingsView(client, ADMIN, await reviewOf(client, TALKING));
  const named = roleScores.flatMap(({ level }) => level ?? []);
  assert.ok(named.length > 0 && named.every((level) => levelNames.includes(level)));
  assert.ok(named.includes(row.level ?? ""), "the analysis and the course name one level");
});
