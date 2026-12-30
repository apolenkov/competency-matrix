// The existing Node and Playwright runners retain their options; their reports are also checked.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  browserCounts,
  browserMinimum,
  type Counts,
  isVerified,
  listedBrowserCount,
  shardBrowserMinimum,
  stripShard,
  unitCounts,
} from "./test-counts.ts";

const MAX_REPORT_BYTES = 33_554_432;
const PLAYWRIGHT_CLI = "node_modules/@playwright/test/cli.js";

interface Result {
  counts: Counts;
  passed: boolean;
}

function unit(arguments_: readonly string[]): Result {
  const result = spawnSync(process.execPath, ["--test", "--test-reporter=tap", ...arguments_], {
    encoding: "utf8",
    maxBuffer: MAX_REPORT_BYTES,
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (result.error) throw result.error;
  process.stdout.write(result.stdout);
  return { counts: unitCounts(result.stdout), passed: result.status === 0 };
}

function listBrowser(arguments_: readonly string[]): number {
  const folder = mkdtempSync(path.join(tmpdir(), "browser-test-list-"));
  try {
    const report = path.join(folder, "list.json");
    const result = spawnSync(
      process.execPath,
      [PLAYWRIGHT_CLI, "test", "--list", "--reporter=json", ...arguments_],
      {
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: report },
        stdio: ["ignore", "ignore", "inherit"],
      },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`Playwright list failed with exit ${String(result.status)}`);
    }
    return listedBrowserCount(readFileSync(report, "utf8"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function browser(arguments_: readonly string[]): Result {
  const folder = mkdtempSync(path.join(tmpdir(), "browser-test-result-"));
  try {
    const report = path.join(folder, "result.json");
    const result = spawnSync(
      process.execPath,
      [PLAYWRIGHT_CLI, "test", "--reporter=list,json", ...arguments_],
      {
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: report },
        stdio: "inherit",
      },
    );
    if (result.error) throw result.error;
    return { counts: browserCounts(readFileSync(report, "utf8")), passed: result.status === 0 };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function parseFloor(mode: string | undefined, floor: string | undefined): number {
  if (mode === "browser" && floor === "suite") return browserMinimum(process.env);
  const minimum = Number(floor);
  if (!Number.isSafeInteger(minimum) || minimum <= 0 || (mode !== "unit" && mode !== "browser")) {
    throw new Error("Usage: node src/entry/test-gate.ts unit|browser <minimum|suite> [arguments]");
  }
  return minimum;
}

function resolveBrowserMinimum(floor: number, arguments_: readonly string[]): number {
  const { isSharded, fullArguments } = stripShard(arguments_);
  // Check the full suite floor before sharding, then require every test assigned to this shard.
  return isSharded
    ? shardBrowserMinimum(floor, listBrowser(fullArguments), listBrowser(arguments_))
    : floor;
}

function main(): void {
  const [mode, floor, ...arguments_] = process.argv.slice(2);
  const minimum = parseFloor(mode, floor);
  const required = mode === "browser" ? resolveBrowserMinimum(minimum, arguments_) : minimum;
  const { counts, passed } = mode === "unit" ? unit(arguments_) : browser(arguments_);
  console.log(`Test gate: ${JSON.stringify(counts)}, minimum=${String(required)}`);
  if (!passed || !isVerified(counts, required)) process.exitCode = 1;
}

if (import.meta.main) main();
