// The marks of the administrator count: every sheet that shows the calculation shows what will be issued, and
// one person is in one state on every screen.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { teamCard } from "../admin/teams.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { peopleList } from "../people-list/people-list.ts";
import { personView } from "../person/card-view.ts";
import {
  ADMIN,
  HOST,
  LEAD,
  person,
  refusal,
  reviewOf,
  skillsForLead,
  talked,
  TALKING,
  training,
  WAITING,
} from "./blind.fixtures.ts";
import { resultSheet } from "./result-sheet.ts";
import { talkSheet } from "./talk-sheet.ts";

/**
The administrator answers every skill of the catalogue with one mark, as sent.
*/
async function rateByAdmin(client: PrismaClient, reviewId: string, value: number): Promise<void> {
  const { main, rest } = await skillsForLead(client, reviewId);
  const ids = [...main, ...rest];
  await client.rating.createMany({
    data: ids.map((skillId) => ({
      reviewId,
      skillId,
      side: "ADMIN" as const,
      value,
      authorId: ADMIN.personId,
      sentAt: new Date(),
    })),
  });
}

test("the talk and the analysis show the score and the marks that will be issued", async (t) => {
  const client = await training(t);
  const reviewId = await talked(client);
  const before = await talkSheet(client, HOST, reviewId);
  await rateByAdmin(client, reviewId, 0);
  const talk = await talkSheet(client, HOST, reviewId);
  assert.notDeepEqual(talk.score, before.score);
  const view = await ratingsView(client, ADMIN, reviewId);
  assert.ok(view.skills.every(({ lead }) => lead === 0));
  const { people } = await adminSheet(client, ADMIN, "read");
  const row = required(people.find((each) => each.reviewId === reviewId));
  await callerOf(client, HOST).issue({ reviewId });
  const issued = await resultSheet(client, ADMIN, reviewId);
  assert.deepEqual(talk.score, issued.score);
  assert.deepEqual([row.points, row.level], [issued.score.points, issued.score.level]);
  // Neither the employee nor the tech lead reaches the sheets with the marks of the administrator.
  for (const viewer of [person(TALKING), LEAD]) {
    await refusal(talkSheet(client, viewer, reviewId));
    await refusal(ratingsView(client, viewer, reviewId));
  }
});

test("a person rated by the administrator is in one state on every screen", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, WAITING);
  await rateByAdmin(client, reviewId, 2);
  const card = await personView(client, ADMIN, WAITING);
  const { rows } = await peopleList(client, ADMIN);
  const listed = rows.find(({ personId }) => personId === WAITING);
  const { teamId } = await client.person.findUniqueOrThrow({ where: { id: WAITING } });
  const team = await teamCard(client, ADMIN, required(teamId));
  const member = team.members.find(({ personId }) => personId === WAITING);
  assert.deepEqual([card.state, listed?.state, member?.state], ["rated", "rated", "rated"]);
});
