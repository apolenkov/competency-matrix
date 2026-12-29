// An assessed administrator learns their own role neither from a journal nor from the counts of the roles.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { RATING_MODE } from "../../contract/rating-mode.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { personCard } from "../person/card-view.ts";
import { ADMIN, person, TALKING, training } from "../review/blind.fixtures.ts";
import { writeDecision } from "../store/journal.ts";
import { roleList, roleView } from "./catalog-views.ts";
import { journalView } from "./journal.ts";

type Viewer = typeof ADMIN;

const NEW_NAME = "Игорь Новый";
const OWN = person(TALKING, { isAdmin: true });

async function journals(client: PrismaClient, viewer: Viewer): Promise<string[]> {
  const { rows } = await journalView(client, viewer, {});
  const { view } = await personCard(client, viewer, TALKING);
  return [rows, view.journal].map((lines) => lines.map(({ what }) => what).join("\n"));
}

test("no journal tells an administrator the role another one has given them", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const { view, options } = await personCard(client, ADMIN, TALKING);
  const manualRole = required(options.roles.find((role) => role !== view.role));
  const edit = {
    personId: TALKING,
    name: view.name,
    jobTitleId: view.jobTitleId,
    gradeId: view.gradeId,
    teamId: view.team?.id ?? null,
    manualRole,
  };
  const api = callerOf(client, ADMIN);
  await api.savePerson(edit);
  const line = `» → «${manualRole}»`;
  const seen = await journals(client, ADMIN);
  assert.ok(seen.every((words) => words.includes(line)));
  const own = await journals(client, OWN);
  assert.ok(own.every((words) => !words.includes("роль «")));
  // The rest of what was changed about them stays in sight, with words and without.
  await api.savePerson({ ...edit, name: NEW_NAME });
  const actorId = ADMIN.personId;
  await writeDecision(client, { actorId, action: "CHANGE_PERSON", targetId: TALKING });
  const { rows } = await journalView(client, OWN, {});
  const said = rows.map(({ what }) => what);
  assert.ok(said.some((what) => what.includes(`→ «${NEW_NAME}»`)));
  assert.ok(said.includes(`изменён человек: ${NEW_NAME}`));
});

test("nobody learns from a journal that another administrator changed their mode", async (t) => {
  const client = await training(t);
  const person = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  const { name, jobTitleId, gradeId, teamId, manualRole } = person;
  const card = { personId: TALKING, name, jobTitleId, gradeId, teamId, manualRole };
  const modes = { ratingMode: RATING_MODE.selfOnly, ratingModeWas: person.ratingMode };
  await callerOf(client, ADMIN).savePerson({ ...card, ...modes });
  const seen = await journals(client, ADMIN);
  assert.ok(seen.every((words) => words.includes("оценка «")));
  const own = await journals(client, OWN);
  assert.ok(own.every((words) => !words.includes("оценка «")));
});

test("the count of a role leaves the viewer out", async (t) => {
  const client = await training(t);
  const { role } = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  const countFor = async (viewer: Viewer): Promise<number> => {
    const roles = await roleList(client, viewer);
    const { id } = required(roles.find(({ name }) => name === role));
    const { people } = await roleView(client, viewer, id);
    return people;
  };
  const free = await client.person.create({ data: { name: "Второй админ", isAdmin: true } });
  const all = await countFor(person(free.id, { isAdmin: true }));
  assert.equal(await countFor(OWN), all - 1);
});
