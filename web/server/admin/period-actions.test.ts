// Assessments the administrator starts and sums up: no fields, no due date.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { ADMIN, LEAD, person, refusal, TALKING, training } from "../review/blind.fixtures.ts";
import { nextPeriodCode } from "./period-actions.ts";

async function openId(client: PrismaClient): Promise<string> {
  const period = await client.period.findFirst({
    where: { closedAt: null },
    select: { id: true },
  });
  return required(period?.id);
}

test("a new assessment takes the current month by the clock of Moscow", () => {
  assert.equal(nextPeriodCode(undefined, new Date("2026-12-26T12:00:00Z")), 202_612);
  assert.equal(nextPeriodCode(202_609, new Date("2026-12-26T12:00:00Z")), 202_612);
  // Half past nine in the evening by Greenwich is already the next year in Moscow.
  assert.equal(nextPeriodCode(202_609, new Date("2026-12-31T21:30:00Z")), 202_701);
});

test("a month that is taken gives way to the one after the latest", () => {
  const now = new Date("2026-12-26T12:00:00Z");
  assert.equal(nextPeriodCode(202_612, now), 202_701);
  assert.equal(nextPeriodCode(202_701, now), 202_702);
  assert.equal(nextPeriodCode(202_611, new Date("2026-11-02T12:00:00Z")), 202_612);
});

test("the administrator sums up and starts anew without naming a month", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const before = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  await api.closePeriod({ periodId: before.id });
  await api.openPeriod();
  const after = await client.period.findFirstOrThrow({ where: { closedAt: null } });
  assert.equal(after.code, nextPeriodCode(before.code, new Date()));
  assert.ok((await client.review.count({ where: { periodId: after.id } })) > 0);
});

test("a second assessment waits for the results of the current one", async (t) => {
  const client = await training(t);
  const second = callerOf(client, ADMIN).openPeriod();
  assert.equal(await refusal(second), "Сначала подведите итоги текущей оценки");
});

test("the results are summed up once, and only by an administrator", async (t) => {
  const client = await training(t);
  const periodId = await openId(client);
  for (const viewer of [LEAD, person(TALKING)]) {
    const call = callerOf(client, viewer).closePeriod({ periodId });
    assert.equal(await refusal(call), "Это доступно только администратору");
  }
  const api = callerOf(client, ADMIN);
  await api.closePeriod({ periodId });
  assert.equal(await refusal(api.closePeriod({ periodId })), "Итоги уже подведены");
});
