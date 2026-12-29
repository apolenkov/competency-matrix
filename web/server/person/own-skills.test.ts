// A person's own skills: only the owner changes them, nobody else hears of them, and no score moves.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PersonalDraft } from "../../contract/personal.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { type Api, callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  LEAD,
  MARK,
  person,
  refusal,
  reviewOf,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { leadSheet, selfSheet } from "../review/sheets.ts";
import { latestSheet } from "../store/periods.ts";
import { leadTeam } from "./lead-view.ts";
import { ownSkills } from "./own-skills.ts";

type Client = Awaited<ReturnType<typeof training>>;

const OWNER = person(TALKING);
const NO_SKILL = "Такого навыка нет";
const TAKEN = "У вас уже есть навык с таким названием";
const ASKED = "Такой навык уже есть в анкете";

function draft(name: string, rest: Partial<PersonalDraft> = {}): PersonalDraft {
  return { name, about: "", value: null, ...rest };
}

async function added(client: Client, viewer: SignedIn, input: PersonalDraft): Promise<string> {
  await callerOf(client, viewer).addOwnSkill(input);
  const skills = await ownSkills(client, viewer);
  return required(skills.at(-1)).id;
}

test("a person adds, changes, removes and brings back an own skill", async (t) => {
  const client = await training(t);
  const api = callerOf(client, OWNER);
  const id = await added(client, OWNER, draft("  Rust ", { about: " Для утилит ", value: 0 }));
  assert.deepEqual(await ownSkills(client, OWNER), [
    { id, name: "Rust", about: "Для утилит", value: 0 },
  ]);
  const changed = { id, name: "Rust и Cargo", about: "", value: 3 } as const;
  await api.editOwnSkill(changed);
  // The same words again are no change and no line of the journal.
  await api.editOwnSkill(changed);
  await api.removeOwnSkill({ id });
  assert.deepEqual(await ownSkills(client, OWNER), []);
  await api.restoreOwnSkill({ id });
  assert.deepEqual(await ownSkills(client, OWNER), [changed]);
  const events = await client.auditEvent.findMany({
    where: { action: "CHANGE_PERSONAL_SKILL" },
    orderBy: { at: "asc" },
  });
  assert.deepEqual(
    events.map(({ actorId, subject }) => [actorId, subject]),
    [
      [TALKING, "добавлен «Rust»"],
      [TALKING, "исправлен «Rust и Cargo»"],
      [TALKING, "удалён «Rust и Cargo»"],
      [TALKING, "возвращён «Rust и Cargo»"],
    ],
  );
});

test("somebody else's skill is refused as an unknown one, for the administrator too", async (t) => {
  const client = await training(t);
  const id = await added(client, OWNER, draft("Rust"));
  const removed = await added(client, OWNER, draft("Go"));
  await callerOf(client, OWNER).removeOwnSkill({ id: removed });
  const before = await client.personalSkill.findMany({ orderBy: { id: "asc" } });
  for (const viewer of [LEAD, ADMIN, person(WAITING)]) {
    const api = callerOf(client, viewer);
    for (const target of [id, removed, "unknown"]) {
      const edit = api.editOwnSkill({ id: target, ...draft("Мой") });
      assert.equal(await refusal(edit), NO_SKILL);
      assert.equal(await refusal(api.removeOwnSkill({ id: target })), NO_SKILL);
      assert.equal(await refusal(api.restoreOwnSkill({ id: target })), NO_SKILL);
    }
  }
  assert.deepEqual(await client.personalSkill.findMany({ orderBy: { id: "asc" } }), before);
});

test("an empty, a long and a taken name are refused with their own words", async (t) => {
  const client = await training(t);
  const api = callerOf(client, OWNER);
  const id = await added(client, OWNER, draft("Язык Rust"));
  const second = await added(client, OWNER, draft("Go"));
  const [asked] = await latestSheet(client);
  const cases = [
    ["  ", "Введите название навыка"],
    ["я".repeat(201), "Название длиннее 200 знаков"],
    [" язык   RUST ", TAKEN],
    [` ${required(asked).name.toUpperCase()} `, ASKED],
  ] as const;
  for (const [name, words] of cases) {
    const input = draft(name);
    assert.equal(await refusal(api.addOwnSkill(input)), words);
    const edit = api.editOwnSkill({ id: second, ...input });
    assert.equal(await refusal(edit), words);
  }
  // The own name is no obstacle to itself, and a removed one is free until it comes back.
  await api.editOwnSkill({ id, ...draft("ЯЗЫК Rust") });
  await api.removeOwnSkill({ id });
  await api.addOwnSkill(draft("Язык Rust"));
  assert.equal(await refusal(api.restoreOwnSkill({ id })), TAKEN);
});

test("two windows do not add one name twice", async (t) => {
  const client = await training(t);
  const api = callerOf(client, OWNER);
  await Promise.allSettled([api.addOwnSkill(draft("Rust")), api.addOwnSkill(draft("rust"))]);
  assert.equal(await client.personalSkill.count(), 1);
});

test("the list stays open after the sending and after the end of the period", async (t) => {
  const client = await training(t);
  const id = await added(client, OWNER, draft("Rust"));
  const period = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await callerOf(client, ADMIN).closePeriod({ periodId: period.id });
  assert.equal(await selfSheet(client, OWNER), null);
  await callerOf(client, OWNER).editOwnSkill({ id, ...draft("Rust", { value: 2 }) });
  await added(client, OWNER, draft("Go"));
  const skills = await ownSkills(client, OWNER);
  assert.deepEqual(
    skills.map(({ name, value }) => [name, value]),
    [
      ["Rust", 2],
      ["Go", null],
    ],
  );
});

test("completing the sheet leaves personal skills separate", async (t) => {
  const client = await training(t);
  const owner = person(FILLING);
  const id = await added(client, owner, draft("Rust", { value: 1 }));
  const reviewId = await reviewOf(client, FILLING);
  const before = await client.personalSkill.findMany();
  const sheet = required(await selfSheet(client, owner));
  const ratings = sheet.skills
    .filter(({ isOptional }) => !isOptional)
    .map(({ id: skillId }) => ({ skillId, value: 0 }));
  await callerOf(client, owner).saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings,
  });
  assert.equal(await client.rating.count({ where: { skillId: id } }), 0);
  assert.deepEqual(await client.personalSkill.findMany(), before);
  const save = callerOf(client, LEAD).save({ reviewId, ratings: [{ skillId: id, value: 1 }] });
  assert.equal(await refusal(save), "Этого навыка нет в каталоге");
});

async function leadAnswers(client: Client, reviewId: string): Promise<unknown> {
  const api: Api = callerOf(client, LEAD);
  return [
    await leadSheet(client, LEAD, reviewId),
    await leadTeam(client, LEAD),
    await api.leadPerson({ personId: TALKING }),
    await api.myCard(),
    await api.myJournal(),
    await ownSkills(client, LEAD),
  ];
}

async function colleagueAnswers(client: Client): Promise<unknown> {
  const colleague = person(WAITING);
  const api = callerOf(client, colleague);
  return [
    await selfSheet(client, colleague),
    await api.myCard(),
    await api.myJournal(),
    await ownSkills(client, colleague),
  ];
}

async function scores(client: Client, reviewId: string): Promise<unknown> {
  return [
    await adminSheet(client, ADMIN, "read"),
    await ratingsView(client, ADMIN, reviewId),
    await callerOf(client, ADMIN).people(),
    await selfSheet(client, OWNER),
  ];
}

test("neither the lead nor a colleague gets a word, and no score or count moves", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  // The catalogue is filled and the looks are written at the first reading, so it comes before the comparison.
  await callerOf(client, ADMIN).roles();
  await scores(client, reviewId);
  const lead = await leadAnswers(client, reviewId);
  const colleague = await colleagueAnswers(client);
  const numbers = await scores(client, reviewId);
  const id = await added(client, OWNER, draft(MARK, { about: MARK, value: 3 }));
  await callerOf(client, ADMIN).keepSkillPersonal({ id, name: MARK, about: MARK });
  await callerOf(client, OWNER).removeOwnSkill({ id });
  await callerOf(client, OWNER).restoreOwnSkill({ id });
  assert.deepEqual(await leadAnswers(client, reviewId), lead);
  assert.deepEqual(await colleagueAnswers(client), colleague);
  assert.deepEqual(await scores(client, reviewId), numbers);
});

test("an administrator who still checks the person hears nothing in the journals", async (t) => {
  const client = await training(t);
  const id = await added(client, person(WAITING), draft(MARK));
  await callerOf(client, ADMIN).keepSkillPersonal({ id, name: MARK, about: "" });
  const read = async (viewer: SignedIn): Promise<string> => {
    const api = callerOf(client, viewer);
    return JSON.stringify([await api.journal({}), await api.personView({ personId: WAITING })]);
  };
  const [open, blind] = [await read(ADMIN), await read(ADMIN_LEAD)];
  assert.ok(open.includes(`личные навыки: добавлен «${MARK}»`));
  // Both journals identify the person whose skill the administrator reviewed.
  const kept = `личные навыки: Ольга Ключева, «${MARK}» оставлен личным`;
  assert.ok(open.includes(kept));
  const card = await callerOf(client, ADMIN).personView({ personId: WAITING });
  assert.ok(card.journal.some(({ what }) => what === kept));
  assert.ok(!blind.includes(MARK));
  // The other lines without a target are still there.
  await callerOf(client, ADMIN).createRole({ name: "Новая роль" });
  const later = await read(ADMIN_LEAD);
  assert.ok(later.includes("новая роль «Новая роль»"));
});
