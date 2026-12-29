import assert from "node:assert/strict";
import test from "node:test";

import { loadCatalog } from "../../../src/io/catalog.ts";
import {
  mainShare,
  mainSkills,
  roleSkills,
  weightIn,
} from "../../../src/logic/review/main-skills.ts";
import { readCatalog } from "./catalog.ts";

test("the main skills are the fewest that hold 70 % of the weight in every role", () => {
  const { skills } = loadCatalog();
  for (const role of [0, 1, 2, 3, 4, 5, 6]) {
    const weights = mainSkills(skills, role).map((skill) => weightIn(skill, role));
    const sum = weights.reduce((total, weight) => total + weight, 0);
    assert.ok(sum >= 700, `role ${role}: ${sum}`);
    assert.ok(sum - (weights.at(-1) ?? 0) < 700, `role ${role} takes one skill too many`);
    const rest = roleSkills(skills, role).length - weights.length;
    // Two equal weights are both required to reach 70 percent.
    assert.equal(rest, role === 3 ? 0 : 1, `remaining skills of role ${role}`);
    // The weights of a role add up to 1000.
    assert.equal(mainShare(skills, role), Math.floor(sum / 10), `role ${role}`);
  }
});

test("the role minimums of the catalogue stand between 0 and 100, and an old file has none", () => {
  const base = { roles: ["Роль"], thresholds: [0], skills: [] };
  assert.equal(readCatalog(base).roleMinimums, undefined, "a snapshot written before the field");
  assert.deepEqual(readCatalog({ ...base, roleMinimums: [0] }).roleMinimums, [0]);
  assert.deepEqual(readCatalog({ ...base, roleMinimums: [40, 100] }).roleMinimums, [40, 100]);
  assert.throws(() => readCatalog({ ...base, roleMinimums: [-1] }));
  assert.throws(() => readCatalog({ ...base, roleMinimums: [101] }));
});
