// An assessed administrator reads nothing of the own check on the screens of the administrator.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { peopleList } from "../people-list/people-list.ts";
import { personCard } from "../person/card-view.ts";
import { ADMIN, FILLING, person, TALKING, training } from "../review/blind.fixtures.ts";
import { adminSheet } from "./admin-sheet.ts";
import { teamCard } from "./teams.ts";

const ISSUED = "anna-berezova";

/**
What every screen of the administrator says of the viewer themselves.
*/
async function ownRows(client: PrismaClient, personId: string) {
  const viewer = person(personId, { isAdmin: true });
  const own = <Row extends { readonly personId: string }>(rows: readonly Row[]): Row =>
    required(rows.find((row) => row.personId === personId));
  const course = await adminSheet(client, viewer, "read");
  const { rows } = await peopleList(client, viewer);
  const { view } = await personCard(client, viewer, personId);
  const { members } = await teamCard(client, viewer, required(view.team?.id));
  return {
    periodRows: [own(course.people)],
    listed: own(rows),
    view,
    member: own(members),
  };
}

test("the own row has neither a count of skills nor a stage, before the issue and after it", async (t) => {
  const client = await training(t);
  for (const personId of [FILLING, TALKING, ISSUED]) {
    const { periodRows, listed, view, member } = await ownRows(client, personId);
    for (const { stage, filled, lastMove, points } of periodRows) {
      assert.deepEqual([stage, filled, lastMove, points], [null, null, "", null], personId);
    }
    for (const { state, draft } of [listed, view, member]) {
      assert.deepEqual([state, draft], ["hidden", null], personId);
    }
  }
});

test("the own issued result is absent from the visible results and the dashboard", async (t) => {
  const client = await training(t);
  const countFor = async (viewer: typeof ADMIN): Promise<number> => {
    const { people } = await adminSheet(client, viewer, "analysis");
    const { rows } = await peopleList(client, viewer, "summary");
    const shown = people.filter(({ stage }) => stage === "issued" || stage === "reconsidering");
    assert.equal(rows.filter(({ isIssued }) => isIssued === true).length, shown.length);
    return shown.length;
  };
  const seen = await countFor(ADMIN);
  assert.equal(await countFor(person(ISSUED, { isAdmin: true })), seen - 1);
  assert.equal(await countFor(person(TALKING, { isAdmin: true })), seen);
});
