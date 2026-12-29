// Whoever the stage is hidden from gets one refusal while the talk runs and after the issue.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { rateOffer } from "../admin/rate-offer.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import type { SignedIn } from "../auth/session.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FOREIGN,
  LEAD,
  person,
  refusal,
  shortCourse,
  training,
  WAITING,
} from "./blind.fixtures.ts";

const NOT_NOW = "Изменить ответы сейчас нельзя";
const NO_RECALL = "Отозвать отправку сейчас нельзя";

interface Attempt {
  readonly reviewId: string;
  readonly skillId: string;
}

/**
Every attempt to change the answers of a check, one after another.
*/
async function attempts(
  client: PrismaClient,
  viewer: SignedIn,
  { reviewId, skillId }: Attempt,
): Promise<string[]> {
  const api = callerOf(client, viewer);
  const ratings = [{ skillId, value: 1 }];
  return [
    await refusal(api.save({ reviewId, ratings })),
    await refusal(api.send({ reviewId, skillIds: [skillId] })),
    await refusal(api.recall({ reviewId })),
  ];
}

test("the refusal is the same during the talk and after the issue, and names neither", async (t) => {
  const client = await training(t);
  const { reviewId, rest } = await shortCourse(client);
  const target = { reviewId, skillId: required(rest[0]) };
  const seen = async (): Promise<string[][]> => {
    const answers: string[][] = [];
    for (const viewer of [LEAD, ADMIN_LEAD, person(WAITING)]) {
      answers.push(await attempts(client, viewer, target));
    }
    return answers;
  };
  await callerOf(client, ADMIN).openTalk({ reviewId });
  const talking = await seen();
  assert.deepEqual(talking, [
    [NOT_NOW, NOT_NOW, NO_RECALL],
    [NOT_NOW, NOT_NOW, NO_RECALL],
    [FOREIGN, FOREIGN, FOREIGN],
  ]);
  await callerOf(client, ADMIN).issue({ reviewId });
  assert.deepEqual(await seen(), talking);
});

test("the sheet of the administrator refuses a held back reviewer alike in both stages", async (t) => {
  const client = await training(t);
  const { reviewId, rest } = await shortCourse(client);
  const ratings = [{ skillId: required(rest[0]), value: 1 }];
  const held = callerOf(client, ADMIN_LEAD);
  const seen = async (): Promise<string[]> => [
    await refusal(held.adminSave({ reviewId, ratings })),
    await refusal(held.adminSend({ reviewId, skillIds: rest })),
    await refusal(held.adminSheetOf({ personId: WAITING })),
  ];
  const host = callerOf(client, ADMIN);
  await host.openTalk({ reviewId });
  assert.deepEqual(await seen(), [NOT_NOW, NOT_NOW, NOT_NOW]);
  await host.issue({ reviewId });
  assert.deepEqual(await seen(), [NOT_NOW, NOT_NOW, NOT_NOW]);
  // Somebody who sees the stage is still told the reason.
  assert.equal(await refusal(host.adminSave({ reviewId, ratings })), "Итог уже выдан");
});

test("the own address of an assessed administrator answers alike before the issue and after it", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);
  const own = person(WAITING, { isAdmin: true });
  const seen = async (): Promise<unknown[]> => [
    await rateOffer(client, own, WAITING),
    await refusal(callerOf(client, own).adminSheetOf({ personId: WAITING })),
  ];
  const before = await seen();
  assert.deepEqual(before, [null, FOREIGN]);
  await callerOf(client, ADMIN).openTalk({ reviewId });
  assert.deepEqual(await seen(), before);
  await callerOf(client, ADMIN).issue({ reviewId });
  assert.deepEqual(await seen(), before);
});
