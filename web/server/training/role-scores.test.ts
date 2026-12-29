import assert from "node:assert/strict";
import test from "node:test";

import { ROLES } from "../../../src/io/catalog-files.ts";
import { required } from "../../../src/logic/required.ts";
import { evaluate } from "../../../src/logic/review/score.ts";
import { currentCatalog } from "../store/current-catalog.ts";
import { trainingRatings } from "./training-people.ts";

test("all training scores and levels survive the new role", () => {
  const catalog = currentCatalog();
  const previous = ROLES.length - 1;
  assert.equal(previous, 6);
  const skills = catalog.skills.map((skill) => ({
    ...skill,
    weights: skill.weights.slice(0, previous),
  }));
  const before = trainingRatings(skills);
  const after = trainingRatings(catalog.skills);
  assert.deepEqual(after, before);
  for (const [person, rows] of before) {
    const marks = rows.map(({ skillId: id, self, lead }) => ({ id, self, lead }));
    for (const role of ROLES.slice(0, previous).keys()) {
      const old = evaluate({ ...catalog, skills, role }, marks);
      const now = evaluate({ ...catalog, role }, marks);
      assert.deepEqual([now.points, now.level], [old.points, old.level], person);
    }
  }
  const management = catalog.skills.filter((skill) => required(skill.weights[previous]) > 0);
  assert.ok(management.length > 0);
  assert.equal(
    management.reduce((sum, skill) => sum + required(skill.weights[previous]), 0),
    1000,
  );
});
