// The products of a new assessment are the ones the administrator keeps, not the ones of the file.
import assert from "node:assert/strict";
import test from "node:test";

import fileProducts from "../../../data/products.json" with { type: "json" };
import { required } from "../../../src/logic/required.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { type Api, callerOf, idOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  FILLING,
  LEAD,
  person,
  reviewOf,
  skillsForLead,
  training,
} from "../review/blind.fixtures.ts";
import { selfSheet } from "../review/sheets.ts";
import { lockCatalog } from "./catalog-seed.ts";
import { storedCatalog } from "./stored-catalog.ts";
import { openTestDatabase } from "./testing.fixtures.ts";

type Client = Awaited<ReturnType<typeof training>>;

const kind = "product";
const OWN = "Наш продукт";

async function dictionary(api: Api): Promise<{ readonly id: string; readonly name: string }[]> {
  const books = await api.dictionaries();
  return books.product.map(({ id, name }) => ({ id, name }));
}

async function onSheet(client: Client): Promise<{ readonly id: string; readonly name: string }[]> {
  const sheet = required(await selfSheet(client, person(FILLING)));
  return sheet.skills
    .filter(({ topic }) => topic === "Продукты")
    .map(({ id, name }) => ({ id, name }));
}

async function startNext(client: Client, api: Api): Promise<void> {
  const { id: periodId } = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId });
  await api.openPeriod();
}

test("a new assessment takes the living products in their order, the others keep their own", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const before = await onSheet(client);
  await api.saveEntry({ kind, name: OWN });
  const own = await idOf(api, kind, OWN);
  await api.moveEntry({ kind, id: own, step: -1 });
  await api.deleteEntry({ kind, id: required(before[0]).id });
  const snapshots = () => client.period.findMany({ select: { catalog: true } });
  const earlier = await snapshots();
  assert.deepEqual(await onSheet(client), before, "the open assessment keeps its products");
  await startNext(client, api);
  const expected = await dictionary(api);
  assert.deepEqual(
    expected.map(({ name }) => name),
    [...before.slice(1, -1).map(({ name }) => name), OWN, required(before.at(-1)).name],
  );
  assert.deepEqual(await onSheet(client), expected);
  const later = await snapshots();
  for (const period of earlier) {
    assert.ok(later.some((row) => JSON.stringify(row) === JSON.stringify(period)));
  }
});

test("a product of any id makes a senior", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.saveEntry({ kind, name: OWN });
  await startNext(client, api);
  const skillId = await idOf(api, kind, OWN);
  const reviewId = await reviewOf(client, FILLING);
  const employee = person(FILLING);
  const sheet = required(await selfSheet(client, employee));
  await callerOf(client, employee).saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: sheet.skills
      .filter((row) => !row.isOptional)
      .map(({ id }) => ({ skillId: id, value: 0 })),
  });
  const lead = callerOf(client, LEAD);
  const { main } = await skillsForLead(client, reviewId);
  const skillIds = [...main, skillId];
  await lead.save({ reviewId, ratings: skillIds.map((id) => ({ skillId: id, value: 3 })) });
  await lead.send({ reviewId, skillIds });
  const { people } = await adminSheet(client, ADMIN, "analysis");
  const row = required(people.find(({ personId }) => personId === FILLING));
  assert.deepEqual(row.seniorProducts, [OWN]);
});

test("without products the questionnaire has no such topic", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const all = await dictionary(api);
  for (const { id } of all) await api.deleteEntry({ kind, id });
  await startNext(client, api);
  assert.deepEqual(await onSheet(client), []);
  assert.deepEqual(await dictionary(api), [], "the file does not come back");
  const { people } = await adminSheet(client, ADMIN, "analysis");
  assert.ok(people.length > 0);
});

test("an answer about a product goes on to the next assessment by its id", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const employee = callerOf(client, person(FILLING));
  const products = await onSheet(client);
  const [kept, gone] = products.map(({ id }) => id);
  const ratings = [required(kept), required(gone)].map((skillId) => ({ skillId, value: 2 }));
  const first = await reviewOf(client, FILLING);
  const sheet = required(await selfSheet(client, person(FILLING)));
  const requiredMarks = sheet.skills
    .filter((row) => !row.isOptional)
    .map(({ id, value }) => ({ skillId: id, value: value ?? 0 }));
  await employee.saveOwn({
    reviewId: first,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [...requiredMarks, ...ratings],
  });
  await api.saveEntry({ kind, id: required(kept), name: "Новое имя" });
  await api.deleteEntry({ kind, id: required(gone) });
  await startNext(client, api);
  await employee.fillPrevious({
    reviewId: await reviewOf(client, FILLING),
    expected: "initial",
    requestId: crypto.randomUUID(),
  });
  const { skills } = required(await selfSheet(client, person(FILLING)));
  const row = required(skills.find(({ id }) => id === kept));
  assert.deepEqual([row.name, row.value], ["Новое имя", 2]);
  assert.ok(skills.every(({ id }) => id !== gone));
  const saved = await client.rating.count({ where: { reviewId: first, skillId: required(gone) } });
  assert.equal(saved, 1, "the closed assessment keeps the answer");
});

test("the file fills the products of an empty database once", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  const products = () =>
    client.product.findMany({ where: { deletedAt: null }, orderBy: { position: "asc" } });
  await client.$transaction((store) => lockCatalog(store));
  const filled = await products();
  assert.deepEqual(
    filled.map(({ id, name }) => [id, name]),
    Object.entries(fileProducts),
  );
  await client.product.updateMany({ data: { deletedAt: new Date() } });
  await client.$transaction((store) => lockCatalog(store));
  assert.deepEqual(await products(), []);
});

test("opening a dictionary before the first assessment does not leave products empty on upgrade", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await client.$transaction(lockCatalog);
  assert.equal(await client.period.count(), 0);
  assert.ok(await client.role.count());
  // The previous version could populate all the other dictionaries before it knew products.
  await client.product.deleteMany();
  const catalog = await client.$transaction(storedCatalog);
  assert.deepEqual(
    catalog.skills.filter(({ sourceBlock }) => sourceBlock === "product").map(({ id }) => id),
    Object.keys(fileProducts),
  );
  await client.$transaction(lockCatalog);
  assert.equal(await client.product.count(), Object.keys(fileProducts).length);
});

test("an existing assessment keeps an intentionally empty dictionary on upgrade", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await client.$transaction(lockCatalog);
  await client.product.deleteMany();
  await client.period.create({ data: { code: 202_612, catalog: { skills: [] } } });
  await client.$transaction(lockCatalog);
  assert.equal(await client.product.count(), 0);
});
