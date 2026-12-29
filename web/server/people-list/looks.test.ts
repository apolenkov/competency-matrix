// A look at the analysis is a look at the self-ratings; and nobody finds their own role on any screen.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { teamCard, teamList } from "../admin/teams.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { personCard } from "../person/card-view.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  choiceOf,
  person,
  refusal,
  reviewOf,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { peopleList } from "./people-list.ts";

const ANNA = "anna-berezova";
const READ_ALREADY = "Этот человек уже видел самооценку и не может стать проверяющим в этой оценке";

test("both the scored list and the analysis record the look, a waiting row stays unread", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, TALKING);
  const where = { reviewId };
  const looks = { action: "VIEW_RATINGS" } as const;
  await peopleList(client, ADMIN);
  assert.equal(await client.selfRead.count({ where }), 1);
  assert.equal(await client.auditEvent.count({ where: looks }), 1);
  await adminSheet(client, ADMIN_LEAD, "read");
  const blind = { reviewId: await reviewOf(client, WAITING) };
  assert.equal(await client.selfRead.count({ where: blind }), 0, "a blind tech lead reads nothing");
  await adminSheet(client, ADMIN, "read");
  const read = { reviewId, readerId: ADMIN.personId };
  assert.equal(await client.selfRead.count({ where: read }), 1);
  await client.person.update({ where: { id: ANNA }, data: { isAdmin: true } });
  const anna = callerOf(client, person(ANNA, { isAdmin: true }));
  const back = anna.assignReviewer(await choiceOf(client, reviewId, ADMIN.personId));
  assert.equal(await refusal(back), READ_ALREADY);
});

test("an assessed administrator finds their role neither on the card nor in the lists", async (t) => {
  const client = await training(t);
  const anna = await client.person.findUniqueOrThrow({ where: { id: ANNA } });
  const manualRole = required(anna.role);
  const { role } = await client.review.findUniqueOrThrow({
    where: { id: await reviewOf(client, TALKING) },
  });
  const own = await client.person.update({
    where: { id: TALKING },
    data: { isAdmin: true, manualRole },
  });
  const teamId = required(own.teamId);
  const rolesFor = async (viewer: typeof ADMIN): Promise<(string | null | undefined)[]> => {
    const { view } = await personCard(client, viewer, TALKING);
    const { rows } = await peopleList(client, viewer);
    const { members } = await teamCard(client, viewer, teamId);
    return [
      view.role,
      rows.find(({ personId }) => personId === TALKING)?.role,
      members.find(({ personId }) => personId === TALKING)?.role,
    ];
  };
  const viewer = person(TALKING, { isAdmin: true });
  assert.deepEqual(await rolesFor(viewer), [null, null, null]);
  const { view } = await personCard(client, viewer, TALKING);
  assert.deepEqual([view.manualRole, view.reviewId], [null, null]);
  assert.deepEqual(await rolesFor(ADMIN), [role, role, role]);
});

test("the team tells neither the assessed administrator nor a blind one how far the check is", async (t) => {
  const client = await training(t);
  const stateIn = async (viewer: typeof ADMIN, personId: string): Promise<unknown> => {
    const { teamId } = await client.person.findUniqueOrThrow({ where: { id: personId } });
    const { members } = await teamCard(client, viewer, required(teamId));
    return members.find((member) => member.personId === personId)?.state;
  };
  const own = person(TALKING, { isAdmin: true });
  assert.equal(await stateIn(own, TALKING), "hidden");
  assert.equal(await stateIn(ADMIN, TALKING), "rated");
  assert.equal(await stateIn(ADMIN_LEAD, WAITING), "hidden");
  assert.equal(await stateIn(ADMIN, WAITING), "sent");
  const assessed = async (viewer: typeof ADMIN): Promise<number | undefined> => {
    const rows = await teamList(client, viewer);
    return rows.find(({ name }) => name === "Платформа")?.assessed;
  };
  assert.equal(await assessed(own), Number(await assessed(ADMIN)) - 1);
});
