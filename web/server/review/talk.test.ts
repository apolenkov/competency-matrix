// From the talk to the issue and back: the host, the correction by request and the reconsideration.
import assert from "node:assert/strict";
import test from "node:test";

import { loadCatalog } from "../../../src/io/catalog.ts";
import { required } from "../../../src/logic/required.ts";
import { roleSkills } from "../../../src/logic/review/main-skills.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { TRAINING_PEOPLE } from "../training/training-people.ts";
import {
  ADMIN,
  choiceOf,
  FILLING,
  FOREIGN,
  HOST,
  LEAD,
  MARK,
  person,
  rateAs,
  refusal,
  reviewOf,
  shortCourse,
  skillsForLead,
  talked,
  TALKING,
  training,
  WAITING,
} from "./blind.fixtures.ts";
import { resultSheet } from "./result-sheet.ts";
import { leadSheet } from "./sheets.ts";
import { talkSheet } from "./talk-sheet.ts";

const NOT_ASKED = "Поправить можно только навык, о поправке которого просил ведущий разговора";
const EMPLOYEE = person(TALKING);

async function firstMarked(client: PrismaClient, reviewId: string): Promise<[string, number]> {
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const skill = required(skills.find(({ value }) => value !== null && value < 3));
  return [skill.id, required(skill.value ?? undefined)];
}

test("only the host of the talk opens it, writes the agreement and issues", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const others = [ADMIN, LEAD, EMPLOYEE, person("maria-snegova")];
  const nonHosts = others.filter((each) => each !== HOST);
  for (const viewer of nonHosts) {
    const api = callerOf(client, viewer);
    const actions = [
      () => api.openTalk({ reviewId }),
      () => api.saveAgreement({ reviewId, agreement: "Да" }),
      () => api.requestCorrection({ reviewId, skillId: "any", reason: "Да" }),
      () => api.issue({ reviewId }),
      () => api.answer({ reviewId, requestId: "any", isAccepted: true, reply: "" }),
      () => talkSheet(client, viewer, reviewId),
    ];
    for (const action of actions) assert.equal(await refusal(action()), FOREIGN);
  }
});

test("the talk opens when both sides have sent, and a repeat changes nothing", async (t) => {
  const client = await training(t);
  const host = callerOf(client, HOST);
  const filling = await reviewOf(client, FILLING);
  const waiting = await reviewOf(client, WAITING);
  const noLead = "Лид ещё не отправил оценки по всем главным навыкам";
  assert.equal(await refusal(host.openTalk({ reviewId: waiting })), noLead);
  assert.equal(await refusal(host.openTalk({ reviewId: filling })), noLead);
  const { main } = await skillsForLead(client, filling);
  await rateAs(client, filling, main);
  await callerOf(client, LEAD).send({ reviewId: filling, skillIds: main });
  assert.equal(
    await refusal(host.openTalk({ reviewId: filling })),
    "Сотрудник ещё не отправил самооценку",
  );
  const reviewId = await talked(client);
  const opened = await client.review.findUnique({ where: { id: reviewId } });
  await host.openTalk({ reviewId });
  assert.deepEqual(await client.review.findUnique({ where: { id: reviewId } }), opened);
  await host.saveAgreement({ reviewId, agreement: " До марта " });
  const sheet = await talkSheet(client, HOST, reviewId);
  assert.deepEqual([sheet.agreement, sheet.canIssue], ["До марта", true]);
  const long = host.saveAgreement({ reviewId, agreement: "я".repeat(1001) });
  assert.equal(await refusal(long), "Не больше 1000 знаков");
});

test("the tech lead corrects only what the administrator asked, with a reason", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const [host, lead] = [callerOf(client, HOST), callerOf(client, LEAD)];
  const [skillId, from] = await firstMarked(client, reviewId);
  const change = { reviewId, skillId, value: 3 as const, reason: "Показал пример" };
  assert.equal(await refusal(lead.correct(change)), NOT_ASKED);
  await host.requestCorrection({ reviewId, skillId, reason: "Посмотрите ещё раз" });
  const again = host.requestCorrection({ reviewId, skillId, reason: "Да" });
  assert.equal(await refusal(again), "По этому навыку просьба уже есть");
  const { toCorrect } = await leadSheet(client, LEAD, reviewId);
  assert.deepEqual(toCorrect, [{ skillId, reason: "Посмотрите ещё раз" }]);
  assert.equal(await refusal(callerOf(client, ADMIN).correct(change)), FOREIGN);
  const silent = lead.correct({ ...change, reason: " " });
  assert.equal(await refusal(silent), "Напишите, почему меняете оценку");
  await lead.correct(change);
  assert.equal(await refusal(lead.correct(change)), "Оценка та же, менять нечего");
  const history = await client.ratingChange.findMany({
    where: { reviewId },
    omit: { id: true, at: true },
  });
  const actorId = LEAD.personId;
  const reason = "Показал пример";
  assert.deepEqual(history, [
    { reviewId, skillId, side: "LEAD", actorId, fromValue: from, toValue: 3, reason },
  ]);
});

test("a skill without a mark is rated on request and stays sent", async (t) => {
  const client = await training(t);
  const { reviewId, rest } = await shortCourse(client);
  await talked(client, WAITING);
  // The request only reaches a skill of the person's role: of the unmarked ones that leaves the
  // role skills the tech lead left unrated on the short course.
  const role = required(TRAINING_PEOPLE.find(({ id }) => id === WAITING)?.role);
  const inRole = new Set(roleSkills(loadCatalog().skills, role).map(({ id }) => id));
  const skillId = required(rest.find((id) => inRole.has(id)));
  await callerOf(client, HOST).requestCorrection({ reviewId, skillId, reason: "Оцените" });
  await callerOf(client, LEAD).correct({ reviewId, skillId, value: 2, reason: "Оценил" });
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const skill = required(skills.find(({ id }) => id === skillId));
  assert.deepEqual([skill.value, skill.sent], [2, true]);
});

test("the issue needs the talk and something new, and never holds a draft", async (t) => {
  const client = await training(t);
  const { reviewId, rest } = await shortCourse(client);
  const host = callerOf(client, HOST);
  await callerOf(client, LEAD).save({
    reviewId,
    ratings: [{ skillId: required(rest[0]), value: 0, note: MARK }],
  });
  assert.equal(await refusal(host.issue({ reviewId })), "Сначала начните разговор");
  await host.openTalk({ reviewId });
  await host.issue({ reviewId });
  const result = await resultSheet(client, ADMIN, reviewId);
  assert.deepEqual([result.number, result.score.isPreliminary], [1, true]);
  assert.ok(!JSON.stringify(result).includes(MARK));
  assert.equal(await refusal(host.issue({ reviewId })), "После выдачи ничего не изменилось");
  await assert.rejects(client.issuedResult.updateMany({ data: { number: 5 } }));
});

async function issued(client: PrismaClient): Promise<{ reviewId: string; skillId: string }> {
  const reviewId = await talked(client);
  await callerOf(client, HOST).issue({ reviewId });
  const { skills } = await resultSheet(client, ADMIN, reviewId);
  const skillId = required(skills.find(({ lead }) => lead !== null && lead < 3)).id;
  return { reviewId, skillId };
}

test("the employee asks after the issue, the host answers, a new result closes it", async (t) => {
  const client = await training(t);
  const { reviewId, skillId } = await issued(client);
  const [host, lead, own] = [HOST, LEAD, EMPLOYEE].map((viewer) => callerOf(client, viewer));
  const api = { host: required(host), lead: required(lead), own: required(own) };
  const empty = api.own.ask({ reviewId, skillId, example: " " });
  assert.equal(await refusal(empty), "Приложите пример из работы");
  await api.own.ask({ reviewId, skillId, example: MARK });
  const { requests } = await talkSheet(client, HOST, reviewId);
  const requestId = required(requests[0]).id;
  const answer = { reviewId, requestId, isAccepted: true, reply: MARK };
  const silent = api.host.answer({ ...answer, isAccepted: false, reply: "" });
  assert.equal(await refusal(silent), "Объясните, почему отказываете");
  await api.host.answer(answer);
  const sheet = await leadSheet(client, LEAD, reviewId);
  assert.deepEqual(sheet.toCorrect, [{ skillId, reason: "" }], "neither the example nor the reply");
  const before = await resultSheet(client, ADMIN, reviewId);
  await api.lead.correct({ reviewId, skillId, value: 3, reason: "Согласен" });
  assert.deepEqual(await resultSheet(client, ADMIN, reviewId), before);
  await api.host.issue({ reviewId });
  const after = await resultSheet(client, ADMIN, reviewId);
  assert.deepEqual([after.number, after.requests[0]?.state], [2, "settled"]);
  assert.equal(after.skills.find(({ id }) => id === skillId)?.lead, 3);
});

test("the employee learns nothing of a request of the administrator to the tech lead", async (t) => {
  const client = await training(t);
  const { reviewId, skillId } = await issued(client);
  const before = await resultSheet(client, ADMIN, reviewId);
  await callerOf(client, HOST).requestCorrection({ reviewId, skillId, reason: MARK });
  assert.deepEqual(await resultSheet(client, ADMIN, reviewId), before);
  await callerOf(client, EMPLOYEE).ask({ reviewId, skillId, example: "Пример" });
});

test("a request of the employee does not stop the administrator's one for the skill", async (t) => {
  const client = await training(t);
  const { reviewId, skillId } = await issued(client);
  const host = callerOf(client, HOST);
  await callerOf(client, EMPLOYEE).ask({ reviewId, skillId, example: "Пример" });
  const { requests } = await talkSheet(client, HOST, reviewId);
  const requestId = required(requests[0]).id;
  await host.answer({ reviewId, requestId, isAccepted: true, reply: "" });
  await host.requestCorrection({ reviewId, skillId, reason: "Уточните" });
  const { toCorrect } = await leadSheet(client, LEAD, reviewId);
  assert.deepEqual(toCorrect, [{ skillId, reason: "Уточните" }]);
  const again = host.requestCorrection({ reviewId, skillId, reason: "Да" });
  assert.equal(await refusal(again), "По этому навыку просьба уже есть");
});

test("in a closed period nothing changes and the issued result stays", async (t) => {
  const client = await training(t);
  const { reviewId, skillId } = await issued(client);
  const { periodId } = await client.review.findUniqueOrThrow({ where: { id: reviewId } });
  await callerOf(client, ADMIN).closePeriod({ periodId });
  const [host, lead, own] = [HOST, LEAD, EMPLOYEE].map((viewer) => callerOf(client, viewer));
  const actions = [
    () => required(host).requestCorrection({ reviewId, skillId, reason: "Да" }),
    () => required(host).issue({ reviewId }),
    () => required(lead).correct({ reviewId, skillId, value: 3, reason: "Да" }),
    () => required(own).ask({ reviewId, skillId, example: "Да" }),
    async () => callerOf(client, ADMIN).assignReviewer(await choiceOf(client, reviewId, WAITING)),
  ];
  for (const action of actions) assert.equal(await refusal(action()), "Итоги уже подведены");
  const kept = await resultSheet(client, ADMIN, reviewId);
  assert.equal(kept.number, 1);
});
