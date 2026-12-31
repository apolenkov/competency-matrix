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
  shardMinimum,
  unitCounts,
  withoutShard,
} from "./test-counts.ts";

const MAX_REPORT_BYTES = 33_554_432;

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

function playwright(arguments_: readonly string[], isList: boolean): Result {
  const folder = mkdtempSync(path.join(tmpdir(), "browser-test-result-"));
  try {
    const report = path.join(folder, "result.json");
    const result = spawnSync(
      process.execPath,
      [
        "node_modules/@playwright/test/cli.js",
        "test",
        ...arguments_,
        ...(isList ? ["--list", "--reporter=json"] : ["--reporter=list,json"]),
      ],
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

function listed(options: readonly string[]): number {
  const result = playwright(options, true);
  if (!result.passed) throw new Error("Playwright could not list tests");
  return result.counts.total;
}

function verify(result: Result, minimum: number, isExact = false): void {
  const { counts, passed } = result;
  console.log(
    `Test gate: ${JSON.stringify(counts)}, ${isExact ? "expected" : "minimum"}=${String(minimum)}`,
  );
  if (!passed || !isVerified(counts, minimum) || (isExact && counts.total !== minimum))
    process.exitCode = 1;
}

function browser(options: readonly string[]): void {
  const full = withoutShard(options);
  const minimum = browserMinimum(process.env);
  if (full.length === options.length) {
    verify(playwright(options, false), minimum);
    return;
  }
  const expected = shardMinimum(listed(full), listed(options), minimum);
  verify(playwright(options, false), expected, true);
}

function main(): void {
  const [mode, ...options] = process.argv.slice(2);
  if (mode === "browser") {
    browser(options);
    return;
  }
  const minimum = Number(options.shift());
  if (mode !== "unit" || !Number.isSafeInteger(minimum) || minimum <= 0) {
    throw new Error("Usage: node src/entry/test-gate.ts unit <minimum> | browser [test arguments]");
  }
  verify(unit(options), minimum);
}

if (import.meta.main) main();
