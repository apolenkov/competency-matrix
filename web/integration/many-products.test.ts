// A long dictionary of products: the section stays last and optional, and the sheet stays quick.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import test, { type TestContext } from "node:test";

import { required } from "../../src/logic/required.ts";
import { seniorProducts } from "../../src/logic/senior-products.ts";
import { callerOf } from "../server/api/caller.fixtures.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  LEAD,
  person,
  reviewOf,
  training,
} from "../server/review/blind.fixtures.ts";
import { leadSheet, selfSheet } from "../server/review/sheets.ts";
import { lockCatalog } from "../server/store/catalog-seed.ts";
import {
  firstView,
  type Item,
  marksOf,
  planBulk,
  roleProgress,
  topicSections,
} from "../ui/sheet/model.ts";
import { idsIn } from "../ui/sheet/topic-groups.ts";

const COUNT = 42;
const TOPIC = "Продукты";
const PASSES = 50;
/**
Far above a few milliseconds a pass takes, so only a wrong growth fails here, not a busy machine.
*/
const PASS_LIMIT_MS = 50;
const OWN = ["id-40", "id-7"];

interface Row {
  readonly id: string;
  readonly topic: string;
}

function productsOf(skills: readonly Row[]): string[] {
  return skills.filter(({ topic }) => topic === TOPIC).map(({ id }) => id);
}

async function setup(t: TestContext) {
  const client = await training(t);
  await client.$transaction((store) => lockCatalog(store));
  await client.product.deleteMany();
  const ids = Array.from({ length: COUNT }, (_, index) => `id-${String(index)}`);
  const data = ids.map((id, position) => ({ id, position, name: `Продукт ${String(position)}` }));
  await client.product.createMany({ data });
  const links = OWN.map((productId) => ({ personId: FILLING, productId }));
  await client.personProduct.createMany({ data: links });
  const api = callerOf(client, ADMIN);
  const { id: periodId } = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId });
  await api.openPeriod();
  return { client, api, ids, reviewId: await reviewOf(client, FILLING) };
}

test("the products of the person come first for them and an administrator, a lead learns nothing", async (t) => {
  const { client, api, ids, reviewId } = await setup(t);
  const expected = ["id-7", "id-40", ...ids.filter((id) => !OWN.includes(id))];
  const own = required(await selfSheet(client, person(FILLING)));
  const { skills } = await api.adminSheetOf({ personId: FILLING });
  assert.deepEqual(productsOf(own.skills), expected);
  assert.deepEqual(productsOf(skills), expected);
  for (const viewer of [LEAD, ADMIN_LEAD]) {
    const lead = await leadSheet(client, viewer, reviewId);
    assert.deepEqual(productsOf(lead.skills), ids);
  }
});

test("forty-two products are optional, last and out of every fill of the whole sheet", async (t) => {
  const { client, reviewId } = await setup(t);
  const { skills: items } = await leadSheet(client, LEAD, reviewId);
  const last = required(topicSections(items, firstView()).at(-1));
  assert.deepEqual([last.name, last.total, last.rows.length], [TOPIC, 0, COUNT]);
  const products = new Set(productsOf(items));
  assert.equal(roleProgress(items).left, items.filter((row) => !row.isOptional).length);
  assert.ok(idsIn(items, "sheet", null).every((id) => !products.has(id)));
  const employee = callerOf(client, person(FILLING));
  await employee.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: items.filter((row) => !row.isOptional).map(({ id }) => ({ skillId: id, value: 0 })),
  });
  const where = { reviewId, skillId: { in: [...products] } };
  assert.equal(await client.rating.count({ where }), 0, "the zeros go to the role alone");
});

test("a long list keeps every senior product and a quick sheet", async (t) => {
  const { client, reviewId } = await setup(t);
  const { skills } = await leadSheet(client, LEAD, reviewId);
  const items: Item[] = skills.map((row) => ({ ...row, value: 3 }));
  const products = new Set(productsOf(items));
  const pairs = items.map(({ id, name, value }) => ({ id, name, lead: value }));
  assert.equal(seniorProducts(pairs, products).length, COUNT);
  const start = performance.now();
  for (let pass = 0; pass < PASSES; pass += 1) {
    const rows = topicSections(items, firstView()).flatMap((topic) => topic.rows);
    const ids = idsIn(rows, "topic", TOPIC);
    const plan = planBulk(marksOf(items, new Map()), ids, {
      scope: "topic",
      value: 1,
      isForce: true,
    });
    assert.equal(plan.writes.length, COUNT);
    assert.equal(roleProgress(items).left, 0);
  }
  const spent = (performance.now() - start) / PASSES;
  t.diagnostic(`one pass takes ${spent.toFixed(2)} ms`);
  assert.ok(spent < PASS_LIMIT_MS, `${String(spent)} ms`);
});
