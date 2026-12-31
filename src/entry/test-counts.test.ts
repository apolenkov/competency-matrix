import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  browserCounts,
  browserMinimum,
  isVerified,
  unitCounts,
  withoutShard,
} from "./test-counts.ts";

const TAP = "# tests 3\n# pass 3\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n";

test("a complete Node report passes its exact floor", () => {
  assert.equal(isVerified(unitCounts(TAP), 3), true);
  assert.equal(isVerified(unitCounts(TAP), 4), false);
});

test("missing, duplicated or inconsistent Node counts are refused", () => {
  assert.throws(() => unitCounts(TAP.replace("# skipped 0\n", "")), /count/u);
  assert.throws(() => unitCounts(TAP + "# tests 3\n"), /count/u);
  const reduced = TAP.replace("# pass 3", "# pass 2");
  assert.equal(isVerified(unitCounts(reduced), 3), false);
});

test("a skip, todo, fail or cancellation is not green", () => {
  for (const name of ["skipped", "todo", "fail", "cancelled"]) {
    const changed = TAP.replace(`# ${name} 0`, () => `# ${name} 1`);
    assert.equal(isVerified(unitCounts(changed), 3), false);
  }
});

test("Playwright must report all expected and no unexpected, skipped or flaky tests", () => {
  const stats = { expected: 55, unexpected: 0, flaky: 0, skipped: 0 };
  const report = (value: typeof stats) => browserCounts(JSON.stringify({ stats: value }));
  assert.equal(isVerified(report(stats), 55), true);
  assert.equal(isVerified(report({ ...stats, expected: 54 }), 55), false);
  for (const name of ["unexpected", "flaky", "skipped"]) {
    assert.equal(isVerified(report({ ...stats, [name]: 1 }), 55), false);
  }
  assert.throws(() => browserCounts("{}"), /stats/u);
});

test("the command entry point rejects an actual Node skip and too-small green suite", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "test-gate-"));
  try {
    const file = path.join(folder, "case.test.ts");
    const gate = path.join(import.meta.dirname, "test-gate.ts");
    const run = (source: string, minimum: string) => {
      writeFileSync(file, source);
      const environment = { ...process.env };
      delete environment.NODE_TEST_CONTEXT;
      return spawnSync(process.execPath, [gate, "unit", minimum, file], {
        encoding: "utf8",
        env: environment,
      });
    };
    const start = 'import test from "node:test";';
    const skipped = run(`${start} test("synthetic", (t) => t.skip());`, "1");
    assert.equal(skipped.status, 1);
    assert.match(skipped.stdout, /skipped":1/u, skipped.stderr);
    const green = `${start} test("synthetic", () => {});`;
    assert.equal(run(green, "2").status, 1);
    assert.equal(run(green, "1").status, 0);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("browser floors follow the projects and provider enabled in Playwright", () => {
  const external = { MATRIX_URL: "https://example.test" };
  const provider = { TRAINING_PASSWORD: "" };
  assert.equal(browserMinimum({}), 325);
  assert.equal(browserMinimum(provider), 327);
  assert.equal(browserMinimum(external), 322);
  assert.equal(browserMinimum({ ...external, ...provider }), 324);
});

const RUNNER = `
const { writeFileSync } = require("node:fs");
const listed = process.argv.includes("--list");
const shard = process.argv.some(arg => arg.startsWith("--shard"));
const size = Number(listed ? (shard ? 17 : process.env.FULL) : process.env.RAN);
const stats = { expected: listed ? 0 : size, skipped: listed ? size : 0, unexpected: 0, flaky: 0 };
writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({ stats, errors: [] }));
`;

test("Playwright reports with errors are rejected", () => {
  const stats = { expected: 55, unexpected: 0, flaky: 0, skipped: 0 };
  assert.throws(
    () => browserCounts(JSON.stringify({ stats, errors: [{ message: "boom" }] })),
    /errors/u,
  );
  assert.throws(() => browserCounts(JSON.stringify({ stats, errors: "bad" })), /errors/u);
});

test("shard arguments are strictly validated before running the full list", () => {
  assert.deepEqual(withoutShard(["--config", "a", "--shard=2/3"]), ["--config", "a"]);
  assert.deepEqual(withoutShard(["--shard", "2/3", "--config", "a"]), ["--config", "a"]);
  for (const invalid of [
    ["--shard=0/2"],
    ["--shard=3/2"],
    ["--shard=abc"],
    ["--shard"],
    ["--shard=1/2", "--shard=2/2"],
  ]) {
    assert.throws(() => withoutShard(invalid), /shard/iu);
  }
});

test("unequal shards require both a full inventory and exactly the selected tests", () => {
  const cwd = mkdtempSync(path.join(tmpdir(), "browser-gate-"));
  try {
    const runner = path.join(cwd, "node_modules/@playwright/test/cli.js");
    mkdirSync(path.dirname(runner), { recursive: true });
    writeFileSync(runner, RUNNER);
    const gate = path.join(import.meta.dirname, "test-gate.ts");
    const run = (full: string, ran: string, ...options: string[]) =>
      spawnSync(process.execPath, [gate, "browser", ...options], {
        cwd,
        env: { FULL: full, RAN: ran },
        encoding: "utf8",
      });
    const green = run("325", "17", "--shard=2/3");
    assert.equal(green.status, 0, green.stderr);
    assert.equal(run("324", "17", "--shard", "2/3").status, 1);
    assert.equal(run("325", "16", "--shard=2/3").status, 1);
    assert.equal(run("325", "18", "--shard=2/3").status, 1);
    assert.equal(run("325", "17").status, 1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
