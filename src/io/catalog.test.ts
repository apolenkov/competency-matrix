import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { evaluateRole } from "../logic/evaluate-role.ts";
import { required } from "../logic/required.ts";
import { validateMatrix } from "../logic/validate-matrix.ts";
import { demoMatrix, loadCatalog, readData } from "./catalog.ts";
import { ROLES } from "./catalog-files.ts";
import { inlineTopics } from "./inline-hints.ts";

test("каталог: прикладные навыки, вес каждой роли ровно 1000", () => {
  const { skills, thresholds } = loadCatalog();
  assert.ok(skills.every((skill) => skill.weights.some(Boolean)));
  assert.ok(skills.every(({ block }) => block === "Library"));
  assert.deepEqual(thresholds, [0, 0.4, 0.7, 0.85]);
  for (const role of ROLES.keys())
    assert.equal(
      skills.reduce((sum, skill) => sum + required(skill.weights[role]), 0),
      1000,
    );
});

test("темы идут в порядке topics.json", () => {
  const { skills } = loadCatalog();
  const topicsFile = new URL("../../data/skill-hints/topics.json", import.meta.url);
  const topics = Object.keys(
    JSON.parse(readFileSync(topicsFile, "utf8")) as Record<string, string>,
  );
  const first = [...new Set(skills.map((skill) => skill.block))];
  assert.deepEqual(first, [...new Set([...topics, ...Object.keys(inlineTopics)])]);
  const runs = skills
    .map((skill) => skill.block)
    .filter((block, index, all) => index === 0 || all[index - 1] !== block);
  assert.deepEqual(runs, first, "навыки одной темы стоят подряд");
  assert.deepEqual(
    skills.map(({ id }) => id),
    ["demo-01", "demo-02", "demo-03"],
    "внутри темы сохраняется порядок навыков из файла",
  );
});

test("пример проходит проверку и содержит только выдуманных сотрудников", () => {
  const data = demoMatrix();
  validateMatrix(data, ROLES);
  assert.ok(data.employees.every(({ name }) => /^Сотрудник \d$/.test(name)));
  const checked = required(data.employees[0]);
  const unchecked = required(data.employees[1]);
  const { period } = required(data.assessments[0]);
  const evaluate = (employeeId: string) => evaluateRole(data, { period, employeeId, role: 2 });
  assert.equal(evaluate(checked.id).coverage, 1);
  assert.equal(evaluate(unchecked.id).pendingReviewCount > 0, true);
  const partial = { ...data, assessments: data.assessments.slice(1) };
  assert.equal(
    evaluateRole(partial, { period, employeeId: checked.id, role: 1 }).level,
    "Неполная оценка",
  );
});

test("the library sample uses three skills without imposing a limit on imported catalogs", () => {
  const { skills } = loadCatalog();
  assert.deepEqual(
    skills.map(({ id }) => id).toSorted((a, b) => a.localeCompare(b)),
    ["demo-01", "demo-02", "demo-03"],
  );
  for (const skill of skills) assert.equal(skill.weights.length, ROLES.length);
});

test("своя папка data/ важнее соседней, из web/ берётся ../data", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "catalog-"));
  const start = process.cwd();
  t.after(() => {
    process.chdir(start);
    rmSync(root, { recursive: true, force: true });
  });
  for (const [folder, owner] of [
    ["data", "outer"],
    ["repository/data", "own"],
  ] as const) {
    mkdirSync(path.join(root, folder), { recursive: true });
    writeFileSync(path.join(root, folder, "catalog.json"), JSON.stringify({ owner }));
  }
  mkdirSync(path.join(root, "repository/web"));
  for (const folder of ["repository", "repository/web"]) {
    process.chdir(path.join(root, folder));
    assert.deepEqual(readData("catalog.json"), { owner: "own" }, folder);
  }
});
