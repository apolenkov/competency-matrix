// Needs a real PostgreSQL with the training people: the embedded one has a single connection and never races.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { leadPerson } from "../person/lead-view.ts";
import { ADMIN, LEAD } from "../review/blind.fixtures.ts";
import { leadSheet } from "../review/sheets.ts";
import { readSettings } from "../settings.ts";
import { connect } from "../store/database.ts";
import { peopleList } from "./people-list.ts";

const ROUNDS = 25;
/**
The administrator is the assigned reviewer of the tech lead in the training people.
*/
const PERSON = LEAD.personId;

async function dashboardRow(client: PrismaClient) {
  const { rows } = await peopleList(client, ADMIN, "summary");
  const { state, reviewId, assessed, canRate } = required(
    rows.find(({ personId }) => personId === PERSON),
  );
  return { isHidden: state === "hidden", reviewId, assessed, canRate };
}

async function raceOnce(client: PrismaClient, reviewId: string): Promise<"before" | "after"> {
  const reviewer = callerOf(client, ADMIN);
  const { skills } = await leadSheet(client, ADMIN, reviewId);
  const skillIds = skills.map(({ id }) => id);
  const main = skills.filter((skill) => skill.main).map(({ id }) => id);
  const rest = skillIds.filter((id) => !main.includes(id));
  await client.rating.updateMany({ where: { reviewId, side: "LEAD" }, data: { sentAt: null } });
  await reviewer.save({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 2 })) });
  await reviewer.send({ reviewId, skillIds: main });
  const [seen] = await Promise.all([
    dashboardRow(client),
    reviewer.send({ reviewId, skillIds: rest }),
  ]);
  const closed = { isHidden: true, reviewId: null, assessed: null, canRate: null };
  const open = { isHidden: false, reviewId, assessed: false, canRate: false };
  // The dashboard shows the person whole or not at all, never a half of the two.
  assert.deepEqual(seen, seen.isHidden ? closed : open);
  assert.deepEqual(await dashboardRow(client), open);
  return seen.isHidden ? "before" : "after";
}

test("the dashboard read beside the last sending shows the person whole or not at all", async (t) => {
  const client = await connect(readSettings());
  t.after(() => client.$disconnect());
  const { reviewId } = await leadPerson(client, ADMIN, PERSON);
  const seen = new Set<string>();
  for (let round = 0; round < ROUNDS; round += 1) seen.add(await raceOnce(client, reviewId));
  t.diagnostic(`seen: ${[...seen].join(", ")}`);
});
