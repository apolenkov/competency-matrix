// One invented person passes all the skills of the role through the web, and the level and the
// points the web shows are those of the plain calculation of src/logic over the same marks.
import assert from "node:assert/strict";
import test from "node:test";

import { loadCatalog } from "../../../src/io/catalog.ts";
import { evaluateRole } from "../../../src/logic/evaluate-role.ts";
import { required } from "../../../src/logic/required.ts";
import { roleSkills } from "../../../src/logic/review/main-skills.ts";
import { LEVEL_NAMES, type MatrixData } from "../../../src/logic/unified-model.ts";
import { adminSheet } from "../admin/admin-sheet.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { sheetSkills } from "../store/catalog.ts";
import { currentCatalog } from "../store/current-catalog.ts";
import { TRAINING_PEOPLE } from "../training/training-people.ts";
import { ADMIN, FILLING, LEAD, person, reviewOf, training } from "./blind.fixtures.ts";
import { selfSheet } from "./sheets.ts";
import { talkSheet } from "./talk-sheet.ts";

// The open period of the training data.
const PERIOD = 202_612;

interface Mark {
  readonly self: number;
  readonly lead: number;
}

/**
The employee puts 2 or 3, the tech lead 1 to 3: the final mark stands in the middle of the scale,
away from every level border.
*/
function marksOf(index: number): Mark {
  return { self: 2 + (index % 2), lead: 1 + (index % 3) };
}

/**
The marks of every skill with a weight in the role, keyed by the skill as the sheets list it.
*/
function marksById(role: number): ReadonlyMap<string, Mark> {
  const { skills } = loadCatalog();
  return new Map(roleSkills(skills, role).map((skill, index) => [skill.id, marksOf(index)]));
}

function marksOn(marks: ReadonlyMap<string, Mark>, ids: readonly string[], side: keyof Mark) {
  return ids.map((skillId) => ({ skillId, value: required(marks.get(skillId))[side] }));
}

/**
The calculation of src/logic over the very marks written to the base, with no code of the web.
*/
function calculated(role: number, marks: ReadonlyMap<string, Mark>) {
  const catalog = loadCatalog();
  const query = { period: PERIOD, employeeId: FILLING };
  const data: MatrixData = {
    ...catalog,
    employees: [],
    assessments: catalog.skills.map(({ id }) => ({
      ...query,
      skillId: id,
      self: marks.get(id)?.self ?? null,
      lead: marks.get(id)?.lead ?? null,
      note: "",
      source: "",
    })),
  };
  return evaluateRole(data, { ...query, role });
}

test("the level and the points on the web are those of src/logic when the role is rated in full", async (t) => {
  const client = await training(t);
  const reviewId = await reviewOf(client, FILLING);
  const role = required(TRAINING_PEOPLE.find(({ id }) => id === FILLING)?.role);
  const own = required(await selfSheet(client, person(FILLING)));
  // The owner's decision: the employee is not told the role, so the answer carries none.
  assert.equal("roleName" in own, false);
  assert.equal("role" in own, false);
  assert.ok(own.skills.every((skill) => !("role" in skill || "weights" in skill)));
  const ids = own.skills.map(({ id }) => id);
  const marks = marksById(role);
  // The client groups the shared catalogue without receiving a role name.
  assert.deepEqual(
    ids,
    sheetSkills(currentCatalog()).map(({ id }) => id),
    "the sheet keeps the order of the catalogue, the role is not seen in it",
  );
  const rated = marks.keys().toArray();
  assert.deepEqual(
    own.skills.filter((skill) => !skill.isOptional).map((skill) => skill.id),
    rated,
  );
  assert.deepEqual(
    new Set(own.skills.filter((skill) => skill.isPrimary).map((skill) => skill.topic)),
    new Set(["Library"]),
  );
  const employee = callerOf(client, person(FILLING));
  await employee.saveOwn({
    reviewId,
    expected: "initial",
    requestId: crypto.randomUUID(),
    ratings: marksOn(marks, rated, "self"),
  });
  const lead = callerOf(client, LEAD);
  await lead.save({ reviewId, ratings: marksOn(marks, rated, "lead") });
  await lead.send({ reviewId, skillIds: rated });
  await callerOf(client, ADMIN).openTalk({ reviewId });
  const result = calculated(role, marks);
  assert.ok(LEVEL_NAMES.includes(result.level), `the web should name the level ${result.level}`);
  const expected = { points: result.points, level: result.level, isPreliminary: false };
  const talk = await talkSheet(client, ADMIN, reviewId);
  assert.deepEqual(talk.score, expected);
  const { people } = await adminSheet(client, ADMIN, "read");
  const row = required(people.find(({ reviewId: id }) => id === reviewId));
  assert.deepEqual(
    { points: row.points, level: row.level, isPreliminary: row.isPreliminary },
    expected,
  );
});
