// Progress and analysis use the skills of the assigned role.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { roleList, roleView } from "../admin/catalog-views.ts";
import { ADMIN, reviewOf, training } from "../review/blind.fixtures.ts";
import { talkSheet } from "../review/talk-sheet.ts";

const ISSUED = "anna-berezova";

test("the period and analysis count the assigned role", async (t) => {
  const client = await training(t);
  const roles = await roleList(client, ADMIN);
  const { people } = await adminSheet(client, ADMIN, "read");
  const shown = people.filter(({ filled }) => filled !== null);
  assert.ok(shown.length > 0);
  for (const { personId, roleName, filled } of shown) {
    const total = required(roles.find((role) => role.name === roleName)).scored;
    assert.equal(filled?.total, total, personId);
  }
  const talk = await talkSheet(client, ADMIN, await reviewOf(client, ISSUED));
  const { scored } = required(roles.find(({ name }) => name === talk.roleName));
  assert.equal(talk.pairCount, scored);
});

test("a role tells its needed skills without a weight from those that give points", async (t) => {
  const client = await training(t);
  const initial = await roleList(client, ADMIN);
  const roleId = required(initial.find(({ name }) => name === "Каталогизатор")).id;
  const row = await client.roleSkill.findFirstOrThrow({ where: { roleId, weight: { gt: 0 } } });
  await client.roleSkill.updateMany({
    where: { roleId, skillId: row.skillId },
    data: { need: 1, weight: 0 },
  });
  const roles = await roleList(client, ADMIN);
  const library = required(roles.find(({ name }) => name === "Каталогизатор"));
  assert.ok(library.needed > library.scored);
  const engineer = required(roles.find(({ name }) => name === "Хранитель"));
  assert.equal(engineer.needed, engineer.scored);
  const { topics } = await roleView(client, ADMIN, library.id);
  const skills = topics.flatMap((topic) => topic.skills);
  const weightless = skills.filter(({ need, isScored }) => need > 0 && !isScored);
  assert.equal(weightless.length, library.needed - library.scored);
  assert.equal(skills.filter(({ isScored }) => isScored).length, library.scored);
});
