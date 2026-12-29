// The queue of personal skills: what an administrator sees, decides and what a period takes from it.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { Suggestion } from "../../contract/personal.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import { ownSkills } from "../person/own-skills.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  LEAD,
  MARK,
  person,
  refusal,
  reviewOf,
  skillsForLead,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { selfSheet } from "../review/sheets.ts";
import { storedCatalog } from "../store/stored-catalog.ts";
import { suggestionQueue } from "./suggestions.ts";

type Client = Awaited<ReturnType<typeof training>>;

const OWNER = person(TALKING);
const GONE = "Такого предложения нет или о нём уже решили";
const CHANGED = "Сотрудник изменил навык, проверьте ещё раз";
/**
The words of the proposal as the administrator sees them.
*/
const SHOWN = { name: "Rust", about: "Пояснение" };

async function propose(client: Client, viewer: SignedIn, name: string): Promise<string> {
  await callerOf(client, viewer).addOwnSkill({ name, about: "Пояснение", value: 2 });
  const skills = await ownSkills(client, viewer);
  return required(skills.at(-1)).id;
}

async function waiting(client: Client, viewer = ADMIN): Promise<readonly Suggestion[]> {
  const { suggestions } = await suggestionQueue(client, viewer);
  return suggestions;
}

async function waitingCount(client: Client): Promise<number> {
  const rows = await waiting(client);
  return rows.length;
}

/**
The first topic and the first two roles of the queue.
*/
async function choiceOf(client: Client): Promise<{ topicId: string; roleIds: string[] }> {
  const { topics, roles } = await suggestionQueue(client, ADMIN);
  return { topicId: required(topics[0]).id, roleIds: roles.slice(0, 2).map(({ id }) => id) };
}

async function endPeriod(client: Client): Promise<void> {
  const { id: periodId } = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await callerOf(client, ADMIN).closePeriod({ periodId });
}

async function nextPeriod(client: Client): Promise<void> {
  await endPeriod(client);
  await callerOf(client, ADMIN).openPeriod();
}

/**
The tech lead with the rights of an administrator sends a mark for every skill of the person.
*/
async function answerAll(client: Client, personId: string): Promise<void> {
  const api = callerOf(client, ADMIN_LEAD);
  const reviewId = await reviewOf(client, personId);
  const { main, rest } = await skillsForLead(client, reviewId);
  const skillIds = [...main, ...rest];
  await api.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 1 })) });
  await api.send({ reviewId, skillIds });
}

test("the queue names the author and the similar skills and holds back the mark", async (t) => {
  const client = await training(t);
  const id = await propose(client, OWNER, "Язык Rust");
  await propose(client, person(WAITING), "  язык   rust ");
  await propose(client, person(WAITING), "Go");
  const { suggestions } = await suggestionQueue(client, ADMIN);
  assert.deepEqual(suggestions[0], {
    id,
    name: "Язык Rust",
    about: "Пояснение",
    author: "Игорь Лугов",
    similar: 1,
  });
  assert.deepEqual(
    suggestions.map(({ similar }) => similar),
    [1, 1, 0],
  );
});

test("the name is held only while the common skill stays in the catalogue", async (t) => {
  const client = await training(t);
  const id = await propose(client, OWNER, "Rust");
  const api = callerOf(client, ADMIN);
  await api.promoteSkill({ id, ...SHOWN, ...(await choiceOf(client)), need: 2 });
  const renamed = { id, name: "Язык Rust", about: "", value: 2 } as const;
  const rename = () => callerOf(client, OWNER).editOwnSkill(renamed);
  assert.match(await refusal(rename()), /название уже не изменить/u);
  const { sharedSkillId } = await client.personalSkill.findUniqueOrThrow({ where: { id } });
  await api.deleteSkill({ skillId: required(sharedSkillId ?? undefined) });
  await rename();
  assert.deepEqual(await ownSkills(client, OWNER), [renamed]);
});

test("a common skill comes with the next period, and the earlier ones stay as they were", async (t) => {
  const client = await training(t);
  const id = await propose(client, OWNER, "Rust");
  const choice = await choiceOf(client);
  const periods = await client.period.findMany({ orderBy: { code: "asc" } });
  const sheet = await selfSheet(client, OWNER);
  await callerOf(client, ADMIN).promoteSkill({ id, ...SHOWN, ...choice, need: 2 });
  assert.deepEqual(await client.period.findMany({ orderBy: { code: "asc" } }), periods);
  assert.deepEqual(await selfSheet(client, OWNER), sheet);
  assert.deepEqual(await waiting(client), []);
  const row = await client.personalSkill.findUniqueOrThrow({ where: { id } });
  assert.deepEqual([row.decision, row.decidedById], ["SHARED", ADMIN.personId]);
  assert.ok(row.decidedAt !== null);
  // Until then the person keeps it in their own list and may still change the mark.
  const changed = { id, name: "Rust", about: "Для утилит", value: 3 } as const;
  await callerOf(client, OWNER).editOwnSkill(changed);
  assert.deepEqual(await ownSkills(client, OWNER), [changed]);
  await nextPeriod(client);
  const skillId = required(row.sharedSkillId ?? undefined);
  for (const viewer of [OWNER, person(WAITING)]) {
    const next = required((await selfSheet(client, viewer)) ?? undefined);
    assert.equal(next.skills.find((skill) => skill.id === skillId)?.value, null);
  }
  assert.deepEqual(await ownSkills(client, OWNER), []);
});

test("a common skill weighs as a skill added on the screen of the role", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const { topicId, roleIds } = await choiceOf(client);
  await api.saveSkill({ name: "Обычный", about: "", stageId: topicId });
  const usual = await client.skill.findFirstOrThrow({ where: { name: "Обычный" } });
  for (const roleId of roleIds) await api.setNeed({ roleId, skillId: usual.id, need: 2 });
  const id = await propose(client, OWNER, "Rust");
  await api.promoteSkill({ id, ...SHOWN, topicId, roleIds, need: 2 });
  const skill = await client.skill.findFirstOrThrow({ where: { name: "Rust" } });
  assert.deepEqual([skill.stageId, skill.about], [topicId, "Пояснение"]);
  const weights = async (skillId: string): Promise<unknown> =>
    client.roleSkill.findMany({
      where: { skillId },
      orderBy: { roleId: "asc" },
      select: { roleId: true, need: true, weight: true },
    });
  assert.deepEqual(await weights(skill.id), await weights(usual.id));
  const { roles, skills } = await client.$transaction((store) => storedCatalog(store));
  const sums = roles.map((_, role) =>
    skills.reduce((sum, each) => sum + (each.weights[role] ?? 0), 0),
  );
  assert.deepEqual(new Set(sums), new Set([1000]));
  const events = await client.auditEvent.findMany({ where: { action: "CHANGE_CATALOG" } });
  assert.ok(events.some(({ subject }) => subject?.startsWith("новый навык «Rust»") === true));
});

test("a skill left personal goes out of the queue and stays with the person", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const id = await propose(client, OWNER, "Rust");
  // The first look fills the catalogue of an empty database.
  const choice = await choiceOf(client);
  const catalog = await client.skill.count();
  await api.keepSkillPersonal({ id, ...SHOWN });
  assert.deepEqual(await waiting(client), []);
  const own = await ownSkills(client, OWNER);
  assert.equal(own.length, 1);
  assert.equal(await client.skill.count(), catalog);
  assert.equal(await refusal(api.keepSkillPersonal({ id, ...SHOWN })), GONE);
  assert.equal(await refusal(api.promoteSkill({ id, ...SHOWN, ...choice, need: 1 })), GONE);
});

test("a wrong choice is refused in words and changes nothing", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const id = await propose(client, OWNER, "Rust");
  const choice = await choiceOf(client);
  const cases = [
    [{ ...choice, need: 0 }, /навык не попадёт в анкету/u],
    [{ ...choice, roleIds: [], need: 1 }, /хотя бы одну роль/u],
    [{ ...choice, roleIds: ["unknown"], need: 1 }, /Такой роли нет/u],
    [{ ...choice, topicId: "unknown", need: 1 }, /Такого этапа нет/u],
  ] as const;
  for (const [{ roleIds, ...rest }, words] of cases) {
    const input = { id, ...SHOWN, roleIds: [...roleIds], ...rest };
    assert.match(await refusal(api.promoteSkill(input)), words);
  }
  await api.saveSkill({ name: "RUST", about: "", stageId: choice.topicId });
  const twin = api.promoteSkill({ id, ...SHOWN, ...choice, need: 1 });
  assert.equal(await refusal(twin), "Такой навык уже есть");
  assert.equal(await waitingCount(client), 1);
});

test("two administrators do not make one skill common twice", async (t) => {
  const client = await training(t);
  const id = await propose(client, OWNER, "Rust");
  const choice = await choiceOf(client);
  const api = callerOf(client, ADMIN);
  const answers = await Promise.allSettled([
    api.promoteSkill({ id, ...SHOWN, ...choice, need: 1 }),
    api.promoteSkill({ id, ...SHOWN, ...choice, need: 1 }),
  ]);
  assert.equal(answers.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal(await client.skill.count({ where: { name: "Rust" } }), 1);
});

test("removed skills and removed people leave the queue", async (t) => {
  const client = await training(t);
  const id = await propose(client, OWNER, "Rust");
  await callerOf(client, OWNER).removeOwnSkill({ id });
  await propose(client, person(WAITING), "Go");
  await callerOf(client, ADMIN).deletePerson({ personId: WAITING });
  assert.deepEqual(await waiting(client), []);
  assert.equal(await refusal(callerOf(client, ADMIN).keepSkillPersonal({ id, ...SHOWN })), GONE);
});

test("an administrator neither sees nor decides their own skill in the queue", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const own = person(TALKING, { isAdmin: true });
  const id = await propose(client, own, "Rust");
  assert.deepEqual(await waiting(client, own), []);
  assert.equal(await refusal(callerOf(client, own).keepSkillPersonal({ id, ...SHOWN })), GONE);
  assert.equal(await waitingCount(client), 1);
});

test("an administrator who checks the person waits until every skill is answered", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: LEAD.personId }, data: { isAdmin: true } });
  const id = await propose(client, person(WAITING), MARK);
  await propose(client, person("anna-berezova"), MARK);
  const blind = await suggestionQueue(client, ADMIN_LEAD);
  assert.ok(blind.suggestions.every((row) => row.id !== id && row.similar === 0));
  const api = callerOf(client, ADMIN_LEAD);
  assert.equal(await refusal(api.keepSkillPersonal({ id, ...SHOWN, name: MARK })), GONE);
  await answerAll(client, WAITING);
  const open = await suggestionQueue(client, ADMIN_LEAD);
  assert.ok(open.suggestions.some((row) => row.id === id));
});

test("the end of the period does not open the skills to a reviewer without answers", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: LEAD.personId }, data: { isAdmin: true } });
  const id = await propose(client, person(WAITING), MARK);
  await propose(client, person("anna-berezova"), "Rust");
  await propose(client, person(WAITING), "Rust");
  const choice = await choiceOf(client);
  await endPeriod(client);
  const suggestions = await waiting(client, ADMIN_LEAD);
  assert.deepEqual(
    suggestions.map(({ name, similar }) => [name, similar]),
    [["Rust", 0]],
  );
  const api = callerOf(client, ADMIN_LEAD);
  const shown = { ...SHOWN, id, name: MARK };
  assert.equal(await refusal(api.keepSkillPersonal(shown)), GONE);
  assert.equal(await refusal(api.promoteSkill({ ...shown, ...choice, need: 1 })), GONE);
  const journals = [await api.journal({}), await api.personView({ personId: WAITING })];
  assert.ok(!JSON.stringify(journals).includes(MARK));
});

test("a reviewer who has answered everything decides after the end of the period", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: LEAD.personId }, data: { isAdmin: true } });
  const id = await propose(client, person(WAITING), MARK);
  await answerAll(client, WAITING);
  await endPeriod(client);
  const suggestions = await waiting(client, ADMIN_LEAD);
  assert.ok(suggestions.some((row) => row.id === id));
  const api = callerOf(client, ADMIN_LEAD);
  assert.ok(JSON.stringify(await api.journal({})).includes(MARK));
  await api.keepSkillPersonal({ ...SHOWN, id, name: MARK });
  assert.equal(await waitingCount(client), 0);
});

test("a reviewer who has handed the person over is an administrator like any other", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: LEAD.personId }, data: { isAdmin: true } });
  await propose(client, person(WAITING), "Rust");
  assert.deepEqual(await waiting(client, ADMIN_LEAD), []);
  const id = await reviewOf(client, WAITING);
  await client.review.update({ where: { id }, data: { reviewerId: ADMIN.personId } });
  const suggestions = await waiting(client, ADMIN_LEAD);
  assert.equal(suggestions.length, 1);
});

test("a decision about words the person has changed since is refused", async (t) => {
  const client = await training(t);
  const id = await propose(client, OWNER, "Rust");
  const choice = await choiceOf(client);
  const api = callerOf(client, ADMIN);
  for (const now of [
    { name: "Go", about: "Пояснение" },
    { name: "Rust", about: "Другое" },
  ]) {
    await callerOf(client, OWNER).editOwnSkill({ id, ...now, value: 2 });
    assert.equal(await refusal(api.keepSkillPersonal({ id, ...SHOWN })), CHANGED);
    const promote = api.promoteSkill({ id, ...SHOWN, ...choice, need: 1 });
    assert.equal(await refusal(promote), CHANGED);
  }
  assert.equal(await client.skill.count({ where: { name: { in: ["Rust", "Go"] } } }), 0);
  // The mark is not shown to the administrator, so its change stops nothing.
  await callerOf(client, OWNER).editOwnSkill({ id, ...SHOWN, value: 0 });
  await api.promoteSkill({ id, ...SHOWN, ...choice, need: 1 });
  assert.equal(await waitingCount(client), 0);
});

test("a skill made common keeps its name until the next period", async (t) => {
  const client = await training(t);
  const id = await propose(client, OWNER, "Rust");
  const choice = await choiceOf(client);
  await callerOf(client, ADMIN).promoteSkill({ id, ...SHOWN, ...choice, need: 1 });
  const before = await ownSkills(client, OWNER);
  for (const name of ["Cargo", "RUST"]) {
    const rename = callerOf(client, OWNER).editOwnSkill({ id, name, about: "", value: 3 });
    assert.equal(
      await refusal(rename),
      "Навык станет общим со следующей оценки, название уже не изменить",
    );
  }
  assert.deepEqual(await ownSkills(client, OWNER), before);
});

test("the questionnaire hides the own skill of the same name from every author", async (t) => {
  const client = await training(t);
  const other = person(WAITING);
  const id = await propose(client, OWNER, "Rust  Lang");
  await propose(client, other, " rust lang ");
  await propose(client, other, "Go");
  const shown = { ...SHOWN, name: "Rust  Lang" };
  const choice = await choiceOf(client);
  await callerOf(client, ADMIN).promoteSkill({ id, ...shown, ...choice, need: 1 });
  const listed = await ownSkills(client, other);
  assert.equal(listed.length, 2);
  const rows = await client.personalSkill.findMany({ orderBy: { id: "asc" } });
  await nextPeriod(client);
  const left = await ownSkills(client, other);
  assert.deepEqual(
    left.map(({ name }) => name),
    ["Go"],
  );
  assert.deepEqual(await client.personalSkill.findMany({ orderBy: { id: "asc" } }), rows);
});

test("nobody but an administrator reads the queue", async (t) => {
  const client = await training(t);
  for (const viewer of [LEAD, OWNER]) {
    assert.equal(
      await refusal(suggestionQueue(client, viewer)),
      "Это доступно только администратору",
    );
  }
});
