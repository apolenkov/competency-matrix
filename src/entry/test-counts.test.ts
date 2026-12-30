import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { browserCounts, isVerified, shardMinimum, unitCounts } from "./test-counts.ts";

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

test("Playwright shard arguments scale the minimum floor and reject invalid shards", () => {
  assert.equal(shardMinimum(324, ["--config", "web/playwright.config.ts"]), 324);
  assert.equal(shardMinimum(324, ["--shard=1/2"]), 162);
  assert.equal(shardMinimum(324, ["--shard", "2/2"]), 162);
  for (const invalid of [["--shard=0/2"], ["--shard=3/2"], ["--shard=abc"], ["--shard"]]) {
    assert.throws(() => shardMinimum(324, invalid), /Invalid shard/u);
  }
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
