// Every sending, recall, draft and sign-in in the journals, and who is not told of them.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PastSending } from "../../contract/sheet.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { journalEntries } from "../admin/journal.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { startSession } from "../auth/session.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import { personCard } from "../person/card-view.ts";
import { leadPerson } from "../person/lead-view.ts";
import { myJournal } from "../person/my-card.ts";
import { lockCatalog } from "../store/catalog-seed.ts";
import { writeDecision } from "../store/journal.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  HOST,
  LEAD,
  person,
  rateAs,
  ratedSkillOf,
  reviewOf,
  shortCourse,
  talked,
  TALKING,
  training,
  WAITING,
} from "./blind.fixtures.ts";
import { ownSheetWithHistory } from "./sheet-journal.ts";
import { leadSheet, selfSheet } from "./sheets.ts";

const OLGA = "Ольга Ключева";
const EMPLOYEE = person(WAITING);
/**
The self-rating of the previous period, sent three months ago.
*/
const PREVIOUS = `Самооценка отправлена: ${OLGA}, N`;
const BREAK_MS = 30 * 60_000;
const LONGER_THAN_BREAK_MS = BREAK_MS + 60_000;

type Journal = readonly { readonly who: string; readonly what: string }[];

const wordsOf = (journal: Journal): string[] => journal.map(({ who, what }) => `${who}: ${what}`);

/**
The kinds of the lines without the numbers, the newest first.
*/
const plain = (lines: readonly string[]): string[] =>
  lines.map((line) => line.replace(/\d+ навык(?:а|ов)?/u, "N"));

async function ownLines(client: PrismaClient, viewer: SignedIn, only: RegExp): Promise<string[]> {
  return wordsOf(await myJournal(client, viewer)).filter((line) => only.test(line));
}

/**
The journal on the card an administrator opens.
*/
async function cardJournal(
  client: PrismaClient,
  viewer: SignedIn,
  personId: string,
): Promise<Journal> {
  const { view } = await personCard(client, viewer, personId);
  return view.journal;
}

async function leadJournal(client: PrismaClient, personId: string): Promise<Journal> {
  const { journal } = await leadPerson(client, LEAD, personId);
  return journal;
}

async function selfSends(client: PrismaClient): Promise<readonly PastSending[]> {
  const sheet = await selfSheet(client, EMPLOYEE);
  return required(sheet ?? undefined).sends;
}

async function firstSkills(client: PrismaClient, personId: string, most: number) {
  const sheet = required((await selfSheet(client, person(personId))) ?? undefined);
  return sheet.skills.slice(0, most).map(({ id }) => id);
}

async function saveOwn(client: PrismaClient, personId: string, skillIds: readonly string[]) {
  const viewer = person(personId);
  const { sheet, expected } = required(await ownSheetWithHistory(client, viewer));
  const ones = new Set(sheet.skills.filter(({ value }) => value === 1).map(({ id }) => id));
  // Always another mark than the one that is there: a repeated one is no change.
  const ratings = skillIds.map((skillId) => ({ skillId, value: ones.has(skillId) ? 2 : 1 }));
  await callerOf(client, viewer).saveOwn({
    reviewId: sheet.reviewId,
    expected,
    requestId: crypto.randomUUID(),
    ratings,
  });
}

test("live edits preserve imported send history without creating recall or send events", async (t) => {
  const client = await training(t);
  const before = await selfSends(client);
  const skills = await firstSkills(client, WAITING, 2);
  await saveOwn(client, WAITING, skills);
  await saveOwn(client, WAITING, skills);
  const expected = [`Самооценка отправлена: ${OLGA}, N`, PREVIOUS];
  assert.deepEqual(await selfSends(client), before);
  assert.deepEqual(plain(await ownLines(client, EMPLOYEE, /Самооценка/u)), expected);
  const common = wordsOf(await journalEntries(client, ADMIN, {}));
  assert.deepEqual(plain(common.filter((line) => /Самооценка.*Ольга/u.test(line))), expected);
});

test("a blocked manual send leaves no line", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const before = await myJournal(client, EMPLOYEE);
  const api = callerOf(client, EMPLOYEE);
  await assert.rejects(api.send({ reviewId, skillIds: [] }), /не видна/u);
  assert.deepEqual(await myJournal(client, EMPLOYEE), before);
});

test("a tech lead finds each sending and recall in their own journal, the person none", async (t) => {
  const client = await training(t);
  const { reviewId, main } = await shortCourse(client);
  const api = callerOf(client, LEAD);
  await api.recall({ reviewId });
  await api.send({ reviewId, skillIds: main });
  const [sent, recalled] = [`отправлена оценка: ${OLGA}, N`, `отозвана оценка: ${OLGA}, N`];
  const lead = await ownLines(client, LEAD, /(?:отправлена|отозвана) оценка: Ольга/u);
  assert.deepEqual(
    plain(lead).map((line) => line.replace("Виктор Озеров: ", "")),
    [sent, recalled, sent],
  );
  assert.ok(lead.every((line) => line.includes(`, ${String(main.length)} навык`)));
  assert.deepEqual(await ownLines(client, EMPLOYEE, /Виктор|оценка:/u), []);
});

test("a tech lead, an administrator or not, learns nothing of the self-rating at work", async (t) => {
  const client = await training(t);
  // The first look of an administrator fills the catalogue, the explanations of the sheet included.
  await client.$transaction((store) => lockCatalog(store));
  const reviewId = await reviewOf(client, WAITING);
  const seen = async (): Promise<string> =>
    JSON.stringify([
      await leadPerson(client, LEAD, WAITING),
      await leadSheet(client, LEAD, reviewId),
      await myJournal(client, LEAD),
      await cardJournal(client, ADMIN_LEAD, WAITING),
      await journalEntries(client, ADMIN_LEAD, {}),
    ]);
  const skills = await firstSkills(client, WAITING, 2);
  const before = await seen();
  const api = callerOf(client, EMPLOYEE);
  await api.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [{ skillId: required(skills[0]), value: null }],
  });
  assert.equal(await seen(), before, "an incomplete sheet");
  await saveOwn(client, WAITING, skills);
  assert.equal(await seen(), before, "a complete sheet");
  await startSession(client, WAITING);
  assert.equal(await seen(), before, "the sign-in");
});

test("an assessed administrator hears of no sending and no recall of their tech lead", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const viewer = person(TALKING, { isAdmin: true });
  const reviewId = await reviewOf(client, TALKING);
  const seen = async (): Promise<string> =>
    JSON.stringify([
      await journalEntries(client, viewer, {}),
      await cardJournal(client, viewer, TALKING),
      await myJournal(client, viewer),
    ]);
  const before = await seen();
  const { skills } = await leadSheet(client, LEAD, reviewId);
  await callerOf(client, LEAD).recall({ reviewId });
  assert.equal(await seen(), before);
  await callerOf(client, LEAD).send({ reviewId, skillIds: skills.map(({ id }) => id) });
  assert.equal(await seen(), before);
  const common = wordsOf(await journalEntries(client, ADMIN, {}));
  assert.ok(common.some((line) => line.includes("отозвана оценка: Игорь Лугов")));
});

test("the own journal holds no step of the tech lead or an administrator about the person", async (t) => {
  const client = await training(t);
  await shortCourse(client);
  const about = { actorId: ADMIN.personId, targetId: WAITING };
  const actions = [
    "CHANGE_REVIEWER",
    "CHANGE_ROLE",
    "CHANGE_TEAM",
    "CHANGE_PERSON",
    "CHANGE_ACCESS",
    "SIGN_IN_LINK",
    "RATE_AS_ADMIN",
    "VIEW_RATINGS",
  ] as const;
  for (const action of actions) await writeDecision(client, { ...about, action });
  const lines = wordsOf(await myJournal(client, EMPLOYEE));
  assert.deepEqual(plain(lines), [`Самооценка отправлена: ${OLGA}, N`, PREVIOUS]);
});

test("a sign-in stands in the own journal alone", async (t) => {
  const client = await training(t);
  await startSession(client, WAITING);
  assert.deepEqual(await ownLines(client, EMPLOYEE, /вход/u), [`${OLGA}: вход`]);
  const { view } = await personCard(client, ADMIN, WAITING);
  const { journal } = await leadPerson(client, LEAD, WAITING);
  const others = [...view.journal, ...journal, ...(await journalEntries(client, ADMIN, {}))];
  assert.ok(others.every(({ what }) => what !== "вход"));
});

test("a draft is one line until a break of more than half an hour, in the own journal alone", async (t) => {
  const client = await training(t);
  const employee = person(FILLING);
  const [first = "", second = "", third = ""] = await firstSkills(client, FILLING, 3);
  await saveOwn(client, FILLING, [first, second]);
  await saveOwn(client, FILLING, [second, third]);
  const one = "Денис Полянский: черновик: изменено 3 навыка";
  assert.deepEqual(await ownLines(client, employee, /черновик/u), [one]);
  const changedAt = new Date(Date.now() - LONGER_THAN_BREAK_MS);
  await client.draftRun.updateMany({ data: { changedAt } });
  await saveOwn(client, FILLING, [first]);
  const after = await ownLines(client, employee, /черновик/u);
  assert.deepEqual(after, ["Денис Полянский: черновик: изменено 1 навык", one]);
  const { view } = await personCard(client, ADMIN, FILLING);
  const others = [...view.journal, ...(await journalEntries(client, ADMIN, {}))];
  assert.ok(others.every(({ what }) => !what.includes("черновик")));
});

test("a break of exactly half an hour does not end the draft, a longer one does", async (t) => {
  const client = await training(t);
  const employee = person(FILLING);
  const [first = "", second = ""] = await firstSkills(client, FILLING, 2);
  await saveOwn(client, FILLING, [first]);
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  await client.draftRun.updateMany({ data: { changedAt: new Date(now - BREAK_MS) } });
  await saveOwn(client, FILLING, [second]);
  const one = "Денис Полянский: черновик: изменено 2 навыка";
  assert.deepEqual(await ownLines(client, employee, /черновик/u), [one]);
  await client.draftRun.updateMany({ data: { changedAt: new Date(now - BREAK_MS - 1) } });
  await saveOwn(client, FILLING, [first]);
  const after = await ownLines(client, employee, /черновик/u);
  assert.deepEqual(after, ["Денис Полянский: черновик: изменено 1 навык", one]);
});

const set = (skillId: string, value: 0 | 3) => ({ skillId, value });

test("a saved mark that was there before neither starts nor prolongs a draft", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const api = callerOf(client, person(FILLING));
  const [first = "", second = ""] = await firstSkills(client, FILLING, 2);
  const saved = await api.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [set(first, 3), set(second, 3)],
  });
  const changedAt = new Date(Date.now() - LONGER_THAN_BREAK_MS);
  await client.draftRun.updateMany({ data: { changedAt } });
  await api.saveOwn({
    reviewId,
    expected: saved.revisionId,
    requestId: crypto.randomUUID(),
    ratings: [set(first, 3)],
  });
  assert.deepEqual(await client.draftRun.findMany({ select: { changedAt: true } }), [
    { changedAt },
  ]);
  await api.saveOwn({
    reviewId,
    expected: saved.revisionId,
    requestId: crypto.randomUUID(),
    ratings: [set(first, 3), set(second, 0)],
  });
  const lines = await ownLines(client, person(FILLING), /черновик/u);
  assert.equal(lines[0], "Денис Полянский: черновик: изменено 1 навык");
});

test("the previous ratings taken over are a draft too", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const employee = person(FILLING);
  const skillId = await ratedSkillOf(client, employee);
  const where = { reviewId, side: "SELF", value: { not: null } } as const;
  await client.rating.deleteMany({ where: { ...where, skillId } });
  const before = await client.rating.count({ where });
  await callerOf(client, employee).fillPrevious({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  const taken = (await client.rating.count({ where })) - before;
  assert.ok(taken > 0);
  const [line] = await ownLines(client, employee, /черновик/u);
  assert.ok(line?.includes(`изменено ${String(taken)} навык`));
});

test("a line that cannot be written takes the sending or the recall back with it", async (t) => {
  const client = await training(t);
  const { reviewId, main } = await shortCourse(client);
  const api = callerOf(client, LEAD);
  const where = { reviewId, side: "LEAD", sentAt: { not: null } } as const;
  const sent = await client.rating.count({ where });
  assert.ok(sent > 0);
  const refuse = () =>
    client.$executeRaw`ALTER TABLE "Sending" ADD CONSTRAINT "refused" CHECK (false) NOT VALID`;
  await refuse();
  await assert.rejects(api.recall({ reviewId }));
  assert.equal(await client.rating.count({ where }), sent);
  await client.$executeRaw`ALTER TABLE "Sending" DROP CONSTRAINT "refused"`;
  await api.recall({ reviewId });
  await refuse();
  await assert.rejects(api.send({ reviewId, skillIds: main }));
  assert.equal(await client.rating.count({ where }), 0);
});

test("a reviewer's new draft starts after the send and recall", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const main = skills.filter((skill) => skill.main).map(({ id }) => id);
  const api = callerOf(client, LEAD);
  await rateAs(client, reviewId, main);
  await api.send({ reviewId, skillIds: main });
  await api.recall({ reviewId });
  const skillId = required(main[0]);
  await api.save({ reviewId, ratings: [{ skillId, value: 2 }] });
  const runs = await client.draftRun.findMany({ where: { reviewId, side: "LEAD" } });
  assert.equal(runs.length, 2);
  assert.ok(runs.some(({ skillIds }) => skillIds.length === 1 && skillIds[0] === skillId));
  assert.ok(runs.some(({ skillIds }) => skillIds.length === main.length));
});

test("the draft of a tech lead names the person and is told to nobody else", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  const skills = await firstSkills(client, WAITING, 1);
  await rateAs(client, reviewId, skills);
  const line = `Виктор Озеров: черновик: изменено 1 навык, ${OLGA}`;
  assert.deepEqual(await ownLines(client, LEAD, /черновик/u), [line]);
  const { view } = await personCard(client, ADMIN, WAITING);
  const { view: ofLead } = await personCard(client, ADMIN, LEAD.personId);
  const others = [
    ...view.journal,
    ...ofLead.journal,
    ...(await leadJournal(client, WAITING)),
    ...(await myJournal(client, EMPLOYEE)),
    ...(await journalEntries(client, ADMIN, {})),
  ];
  assert.ok(others.every(({ what }) => !what.includes("черновик")));
});

test("a correction names the skill and no mark", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const { id: skillId, name } = required(skills.find(({ value, main }) => main && value !== 3));
  await callerOf(client, HOST).requestCorrection({ reviewId, skillId, reason: "Проверить" });
  await callerOf(client, LEAD).correct({ reviewId, skillId, value: 3, reason: "Причина" });
  const line = `Виктор Озеров: исправлена оценка: Игорь Лугов, навык «${name}»`;
  const { view } = await personCard(client, ADMIN, TALKING);
  for (const journal of [
    await journalEntries(client, ADMIN, {}),
    await myJournal(client, LEAD),
    await leadJournal(client, TALKING),
    view.journal,
  ]) {
    assert.ok(wordsOf(journal).includes(line));
  }
  assert.deepEqual(await ownLines(client, person(TALKING), /исправлена/u), []);
});

test("the sheet lists the own sends only", async (t) => {
  const client = await training(t);
  const { reviewId, main } = await shortCourse(client);
  const before = await selfSends(client);
  assert.equal(before.length, 1);
  assert.match(required(before[0]).at, /^22 декабря, 12:00$/u);
  const { sends } = await leadSheet(client, LEAD, reviewId);
  assert.deepEqual(
    sends.map(({ skills }) => skills),
    [main.length],
  );
  const employee = callerOf(client, EMPLOYEE);
  await assert.rejects(employee.recall({ reviewId }), /не видна/u);
  await saveOwn(client, WAITING, await firstSkills(client, WAITING, 1));
  assert.deepEqual(await selfSends(client), before, "edits do not create extra sends");
  const again = await leadSheet(client, LEAD, reviewId);
  assert.deepEqual(again.sends, sends);
  await client.review.update({
    where: { id: reviewId },
    data: { reviewerId: ADMIN.personId },
  });
  const next = await leadSheet(client, ADMIN, reviewId);
  assert.deepEqual(next.sends, [], "a new tech lead has sent nothing");
});

test("training, recall and resending count only required skills while retaining optional marks", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const api = callerOf(client, LEAD);
  const sheet = await leadSheet(client, LEAD, reviewId);
  const requiredCount = sheet.skills.filter((skill) => !skill.isOptional).length;
  assert.equal(requiredCount, 2);
  const common = wordsOf(await journalEntries(client, ADMIN, {}));
  const lines = common.filter((line) => line.includes("Игорь Лугов, "));
  // Both sides this period and the previous self-rating.
  assert.equal(lines.length, 3);
  assert.ok(lines.every((line) => line.endsWith("2 навыка")));
  const sent = sheet.skills.filter((skill) => skill.sent);
  assert.ok(sent.some((skill) => skill.isOptional));
  const history = async () => {
    const rows = await client.sending.findMany({
      where: { reviewId, side: "LEAD" },
      orderBy: { at: "asc" },
    });
    return rows.map((row) => row.skills);
  };
  assert.deepEqual(await history(), [requiredCount]);
  await api.recall({ reviewId });
  await api.send({ reviewId, skillIds: sent.map((skill) => skill.id) });
  const after = await leadSheet(client, LEAD, reviewId);
  assert.equal(after.skills.filter((skill) => skill.sent).length, sent.length);
  assert.deepEqual(await history(), [requiredCount, requiredCount, requiredCount]);
});
