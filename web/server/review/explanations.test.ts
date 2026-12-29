// The sheet explains a skill in the words the administrator keeps in the database.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { lockCatalog } from "../store/catalog-seed.ts";
import { ADMIN, FILLING, LEAD, person, reviewOf, training } from "./blind.fixtures.ts";
import { leadSheet, selfSheet } from "./sheets.ts";

type Client = Awaited<ReturnType<typeof training>>;

const WORDS = "<b>Наше</b> пояснение";

async function skillOf(client: Client) {
  await client.$transaction((store) => lockCatalog(store));
  const include = { stage: true } as const;
  return client.skill.findFirstOrThrow({ where: { stage: { name: "Library" } }, include });
}

/**
What the three sheets of one review say about the skill.
*/
async function shown(client: Client, skillId: string): Promise<string[]> {
  const reviewId = await reviewOf(client, FILLING);
  const sheets = [
    required(await selfSheet(client, person(FILLING))),
    await leadSheet(client, LEAD, reviewId),
    await callerOf(client, ADMIN).adminSheetOf({ personId: FILLING }),
  ];
  return sheets.map(({ skills }) => required(skills.find(({ id }) => id === skillId)).about);
}

function same(text: string): string[] {
  return [text, text, text];
}

test("an edited explanation is on every open sheet at once, as it was typed", async (t) => {
  const client = await training(t);
  const { id: skillId, name, about, stageId } = await skillOf(client);
  assert.notEqual(about, "");
  assert.deepEqual(await shown(client, skillId), same(about));
  await callerOf(client, ADMIN).saveSkill({ skillId, name, about: WORDS, stageId });
  assert.deepEqual(await shown(client, skillId), same(WORDS));
});

test("without its own words a skill shows those of the topic, and then nothing", async (t) => {
  const client = await training(t);
  const { id: skillId, name, stage } = await skillOf(client);
  const api = callerOf(client, ADMIN);
  await api.saveSkill({ skillId, name, about: " ", stageId: stage.id });
  assert.deepEqual(await shown(client, skillId), same(stage.about));
  await api.saveEntry({ kind: "stage", id: stage.id, name: "Library and archive", about: WORDS });
  assert.deepEqual(await shown(client, skillId), same(WORDS), "a renamed topic is still found");
  const { topicAbout } = required(await selfSheet(client, person(FILLING)));
  assert.equal(topicAbout.find(({ topic }) => topic === "Library")?.about, WORDS);
  await api.saveEntry({ kind: "stage", id: stage.id, name: "Library and archive", about: "" });
  assert.deepEqual(await shown(client, skillId), same(""));
});

test("every skill and topic of the first filling has an explanation, the products too", async (t) => {
  const client = await training(t);
  await client.$transaction((store) => lockCatalog(store));
  const { skills, topicAbout } = required(await selfSheet(client, person(FILLING)));
  assert.deepEqual(
    skills.filter(({ about }) => about === "").map(({ id }) => id),
    [],
  );
  for (const { topic, about } of topicAbout) assert.notEqual(about, "", topic);
  assert.deepEqual(
    new Set(topicAbout.map(({ topic }) => topic)),
    new Set(skills.map(({ topic }) => topic)),
  );
  const products = skills.filter(({ topic }) => topic === "Продукты");
  assert.equal(new Set(products.map(({ about }) => about)).size, 1);
});

test("a sheet tells nothing of the skills that are not on it", async (t) => {
  const client = await training(t);
  const { stage } = await skillOf(client);
  const api = callerOf(client, ADMIN);
  await api.saveSkill({
    name: "Будущий навык",
    about: "Тайна следующей оценки",
    stageId: stage.id,
  });
  await api.saveEntry({ kind: "stage", name: "Будущая тема", about: "Тайна новой темы" });
  const own = await selfSheet(client, person(FILLING));
  const lead = await leadSheet(client, LEAD, await reviewOf(client, FILLING));
  assert.doesNotMatch(JSON.stringify([own, lead]), /Тайна/u);
});
