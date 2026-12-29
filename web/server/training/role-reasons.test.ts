// The percent of a role and its explanation are one calculation, for every training person and role.
import assert from "node:assert/strict";
import test from "node:test";

import { matchRoles } from "../../../src/logic/review/role-match.ts";
import { roleReasons, type TopicReason } from "../../../src/logic/review/role-reasons.ts";
import { evaluate, type Marks, sharesOf } from "../../../src/logic/review/score.ts";
import { TOTAL_WEIGHT } from "../../../src/logic/unified-model.ts";
import { currentCatalog } from "../store/current-catalog.ts";
import { trainingRatings } from "./training-people.ts";

/**
The points of a role are rounded to one decimal place, the shares of the skills are not.
*/
const ROUNDING = 0.05 + 1e-6;

type Part = Pick<TopicReason, "gained" | "possible">;

interface Case {
  readonly place: string;
  readonly role: number;
  readonly marks: readonly Marks[];
}

const CATALOG = currentCatalog();

function allCases(): Case[] {
  return [...trainingRatings(CATALOG.skills)].flatMap(([person, rows]) => {
    const marks = rows.map(({ skillId: id, self, lead }) => ({ id, self, lead }));
    return CATALOG.roles.map((name, role) => ({ place: `${person}, ${name}`, role, marks }));
  });
}

function totals(parts: readonly Part[]): Part {
  return {
    gained: parts.reduce((total, { gained }) => total + gained, 0),
    possible: parts.reduce((total, { possible }) => total + possible, 0),
  };
}

function checkTopic({ topic, gained, possible, skills }: TopicReason, place: string): void {
  assert.deepEqual(totals(skills), { gained, possible }, `${place}, ${topic}`);
  const isOver = skills.some((skill) => skill.gained > skill.possible);
  assert.ok(!isOver, `${place}, ${topic}: a skill gives no more than its weight`);
}

function checkCase({ place, role, marks }: Case): void {
  const basis = { ...CATALOG, role };
  const { points } = evaluate(basis, marks);
  const exact = sharesOf(basis, marks).reduce((total, share) => total + share.points, 0);
  assert.ok(Math.abs(exact - points) <= ROUNDING, place);
  const topics = roleReasons(basis, marks);
  const whole = totals(topics);
  assert.deepEqual(whole, { gained: points * 10, possible: TOTAL_WEIGHT * 10 }, place);
  const match = matchRoles({ ...CATALOG, marks }).byRole[role];
  assert.equal(match?.percentage, whole.gained / 100, `${place}: the minimum is held to the sum`);
  for (const topic of topics) checkTopic(topic, place);
}

test("the shares of the skills add up to the percent of every role of every person", () => {
  const cases = allCases();
  assert.ok(cases.length > CATALOG.roles.length);
  for (const row of cases) checkCase(row);
});
