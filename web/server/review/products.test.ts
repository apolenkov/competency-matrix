import assert from "node:assert/strict";
import test from "node:test";

import productNames from "../../../data/products.json" with { type: "json" };
import { required } from "../../../src/logic/required.ts";
import { matchRoles } from "../../../src/logic/review/role-match.ts";
import { seniorProducts } from "../../../src/logic/senior-products.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { effectiveMarks, roleScoresOf } from "../person/score.ts";
import { isProduct } from "../store/catalog.ts";
import { currentCatalog, roleCatalog } from "../store/current-catalog.ts";
import { FILLING, LEAD, person, reviewOf, training } from "./blind.fixtures.ts";
import { leadSheet, selfSheet } from "./sheets.ts";

test("both sides can rate the last product rows on the shared sheet", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const employee = person(FILLING);
  const sheet = required(await selfSheet(client, employee));
  const products = sheet.skills.filter(({ topic }) => topic === "Продукты");
  assert.deepEqual(
    products.map(({ name }) => name),
    Object.values(productNames),
  );
  assert.deepEqual(sheet.skills.slice(-products.length), products);
  const skillId = required(products[0]).id;
  await callerOf(client, employee).saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: [{ skillId, value: 0 }],
  });
  await callerOf(client, LEAD).save({ reviewId, ratings: [{ skillId, value: 3 }] });
  const own = required(await selfSheet(client, employee));
  const lead = await leadSheet(client, LEAD, reviewId);
  assert.equal(own.skills.find((s) => s.id === skillId)?.value, 0);
  assert.equal(lead.skills.find((s) => s.id === skillId)?.value, 3);
  assert.deepEqual(
    lead.skills.slice(-products.length).map(({ name }) => name),
    products.map(({ name }) => name),
  );
});

test("products change neither role matches nor points and levels", () => {
  const base = roleCatalog();
  const full = currentCatalog();
  const marks = effectiveMarks(base.skills.map(({ id }) => ({ id, self: 2, lead: 2 })));
  const products = full.skills.filter((s) => isProduct(s));
  for (const lead of [null, 0, 1, 2, 3]) {
    const all = effectiveMarks([...marks, ...products.map(({ id }) => ({ id, self: 3, lead }))]);
    assert.deepEqual(matchRoles({ ...full, marks: all }), matchRoles({ ...base, marks }));
    assert.deepEqual(roleScoresOf(full, all), roleScoresOf(base, marks));
  }
});

test("only a reviewer mark of three makes a product senior", () => {
  const pairs = [
    { id: "any", name: "Book search", self: 0, lead: 3 },
    { id: "other", name: "Book desk", self: 3, lead: null },
    { id: "usual", name: "Library", self: 3, lead: 3 },
  ];
  const products = new Set(["any", "other"]);
  assert.deepEqual(seniorProducts(pairs, products), ["Book search"]);
  assert.deepEqual(
    seniorProducts(
      pairs.map((row) => ({ ...row, lead: 2 })),
      products,
    ),
    [],
  );
});
