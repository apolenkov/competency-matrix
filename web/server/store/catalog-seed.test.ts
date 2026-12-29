import assert from "node:assert/strict";
import test from "node:test";

import { lockCatalog } from "./catalog-seed.ts";
import { roleCatalog } from "./current-catalog.ts";
import { openTestDatabase } from "./testing.fixtures.ts";

test("only weighted skills are required in the initial catalogue", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await client.$transaction((store) => lockCatalog(store));
  const rows = await client.roleSkill.findMany();
  const { roles, skills } = roleCatalog();
  assert.equal(rows.length, roles.length * skills.length);
  for (const row of rows) assert.equal(row.need > 0, row.weight > 0);
});

test("opening the catalog again preserves weights and manual edits", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await client.$transaction(lockCatalog);
  const { roleId, skillId, need } = await client.roleSkill.findFirstOrThrow({
    where: { need: { gt: 0 } },
  });
  const key = { roleId, skillId, need };
  await client.roleSkillWeight.update({
    where: { roleId_skillId_need: key },
    data: { weight: 12.75 },
  });
  await client.skill.update({ where: { id: skillId }, data: { about: "Edited by hand" } });
  await client.$transaction(lockCatalog);
  const storedWeight = await client.roleSkillWeight.findUniqueOrThrow({
    where: { roleId_skillId_need: key },
  });
  const storedSkill = await client.skill.findUniqueOrThrow({ where: { id: skillId } });
  assert.equal(storedWeight.weight, 12.75);
  assert.equal(storedSkill.about, "Edited by hand");
});
