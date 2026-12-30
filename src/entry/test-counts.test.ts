import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  browserCounts,
  browserMinimum,
  isVerified,
  listedBrowserCount,
  shardBrowserMinimum,
  stripShard,
  unitCounts,
} from "./test-counts.ts";

const TAP = "# tests 3\n# pass 3\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n";

function greenBrowserCounts(expected: number) {
  return browserCounts(
    JSON.stringify({ stats: { expected, unexpected: 0, flaky: 0, skipped: 0 } }),
  );
}

function listReport(skipped: number, errors: unknown[] = []): string {
  return JSON.stringify({ errors, stats: { expected: 0, skipped, unexpected: 0, flaky: 0 } });
}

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

test("browser profiles enforce exact floors and reject a single missing test", () => {
  const samlKey = "TRAINING_PASSWORD";
  const withSaml = Object.fromEntries([[samlKey, "1"]]);
  const external = { MATRIX_URL: "http://localhost:3515" };
  const profiles = [
    [{}, 324],
    [withSaml, 326],
    [external, 321],
    [{ ...external, ...withSaml }, 323],
  ] as const;
  for (const [environment, expectedFloor] of profiles) {
    const floor = browserMinimum(environment);
    assert.equal(floor, expectedFloor);
    assert.equal(isVerified(greenBrowserCounts(expectedFloor), floor), true);
    assert.equal(isVerified(greenBrowserCounts(expectedFloor - 1), floor), false);
  }
});

test("shard parsing strips valid shard flags and rejects malformed or repeated shards", () => {
  assert.deepEqual(stripShard(["--config", "web/playwright.config.ts"]), {
    isSharded: false,
    fullArguments: ["--config", "web/playwright.config.ts"],
  });
  assert.deepEqual(stripShard(["--config", "web/playwright.config.ts", "--shard=1/2"]), {
    isSharded: true,
    fullArguments: ["--config", "web/playwright.config.ts"],
  });
  assert.deepEqual(stripShard(["--shard", "2/2", "--config", "web/playwright.config.ts"]), {
    isSharded: true,
    fullArguments: ["--config", "web/playwright.config.ts"],
  });
  for (const invalid of [
    ["--shard=0/2"],
    ["--shard=3/2"],
    ["--shard=abc"],
    ["--shard"],
    ["--shard=1/2", "--shard=2/2"],
  ]) {
    assert.throws(() => stripShard(invalid), /shard/iu);
  }
});

test("sharded browser runs check the full suite floor and each shard's uneven listed count", () => {
  assert.equal(listedBrowserCount(listReport(321)), 321);
  assert.throws(() => listedBrowserCount(listReport(0)), /Invalid Playwright list/u);
  assert.throws(() => listedBrowserCount(listReport(10, [{ message: "syntax" }])), /errors/u);
  assert.throws(() => listedBrowserCount("{}"), /list report/u);

  // Uneven file sharding: 325 split into 161 + 164, and external 321 split into 163 + 159.
  for (const [suiteFloor, fullCount, shardCount] of [
    [324, 325, 161],
    [324, 325, 164],
    [321, 321, 163],
    [321, 321, 159],
  ] as const) {
    const required = shardBrowserMinimum(suiteFloor, fullCount, shardCount);
    assert.equal(required, shardCount);
    assert.equal(isVerified(greenBrowserCounts(shardCount), required), true);
    assert.equal(isVerified(greenBrowserCounts(shardCount - 1), required), false);
  }
  assert.throws(() => shardBrowserMinimum(324, 323, 161), /below minimum 324/u);
  assert.throws(() => shardBrowserMinimum(321, 320, 159), /below minimum 321/u);
  assert.throws(() => shardBrowserMinimum(324, 324, 0), /Invalid shard test count/u);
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
