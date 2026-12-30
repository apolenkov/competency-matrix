// Test reports must prove that all expected tests ran, not only that the runner exited zero.
export interface Counts {
  total: number;
  passed: number;
  skipped: number;
  todo: number;
  failed: number;
}

const LOCAL_BROWSER_FLOOR = 324;
const LOCAL_SAML_BROWSER_FLOOR = 326;
const EXTERNAL_BROWSER_FLOOR = 321;
const EXTERNAL_SAML_BROWSER_FLOOR = 323;

/**
Minimum Playwright test counts by run profile: MATRIX_URL skips the 4 work-mode tests and adds
first-load.setup.ts; TRAINING_PASSWORD enables the 2 SAML tests.
*/
export const BROWSER_SUITE_FLOORS = {
  local: LOCAL_BROWSER_FLOOR,
  localWithSaml: LOCAL_SAML_BROWSER_FLOOR,
  external: EXTERNAL_BROWSER_FLOOR,
  externalWithSaml: EXTERNAL_SAML_BROWSER_FLOOR,
} as const;

export interface ShardArguments {
  readonly isSharded: boolean;
  readonly fullArguments: readonly string[];
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error("Missing or invalid test count");
  }
  return value;
}

function tapCount(tap: string, name: string): number {
  const pattern = new RegExp(String.raw`^# ${name} (\d+)$`, "gmu");
  const match = pattern.exec(tap);
  if (match === null || pattern.exec(tap) !== null) {
    throw new Error(`Missing or ambiguous TAP count: ${name}`);
  }
  return count(Number(match[1]));
}

export function unitCounts(tap: string): Counts {
  return {
    total: tapCount(tap, "tests"),
    passed: tapCount(tap, "pass"),
    skipped: tapCount(tap, "skipped"),
    todo: tapCount(tap, "todo"),
    failed: tapCount(tap, "fail") + tapCount(tap, "cancelled"),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function browserCounts(report: string): Counts {
  const parsed: unknown = JSON.parse(report);
  if (!isRecord(parsed) || !isRecord(parsed.stats)) throw new Error("Missing Playwright stats");
  const { stats } = parsed;
  const passed = count(stats.expected);
  const failed = count(stats.unexpected) + count(stats.flaky);
  const skipped = count(stats.skipped);
  return { total: passed + failed + skipped, passed, failed, skipped, todo: 0 };
}

export function listedBrowserCount(report: string): number {
  const parsed: unknown = JSON.parse(report);
  if (!isRecord(parsed) || !isRecord(parsed.stats) || !Array.isArray(parsed.errors)) {
    throw new Error("Missing Playwright list report");
  }
  if (parsed.errors.length > 0) throw new Error("Playwright list reported errors");
  const { stats } = parsed;
  const unexpected = count(stats.unexpected) + count(stats.flaky);
  const listed = count(stats.expected) + count(stats.skipped);
  if (listed === 0 || unexpected > 0) throw new Error("Invalid Playwright list count");
  return listed;
}

export function browserMinimum(environment: Readonly<Record<string, string | undefined>>): number {
  const isExternal = environment.MATRIX_URL !== undefined;
  const hasSaml = environment.TRAINING_PASSWORD !== undefined;
  if (isExternal) {
    return hasSaml ? BROWSER_SUITE_FLOORS.externalWithSaml : BROWSER_SUITE_FLOORS.external;
  }
  return hasSaml ? BROWSER_SUITE_FLOORS.localWithSaml : BROWSER_SUITE_FLOORS.local;
}

const SHARD_SPEC = /^([1-9]\d*)\/([1-9]\d*)$/u;

function assertValidShard(raw: string): void {
  const match = SHARD_SPEC.exec(raw);
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (match === null || current > total) throw new Error(`Invalid shard specification: ${raw}`);
}

function findShardIndex(arguments_: readonly string[]): number {
  return arguments_.findIndex((value) => value === "--shard" || value.startsWith("--shard="));
}

function readShardToken(
  arguments_: readonly string[],
  index: number,
): { readonly raw: string; readonly step: number } {
  const argument = arguments_[index] ?? "";
  return argument.startsWith("--shard=")
    ? { raw: argument.slice("--shard=".length), step: 1 }
    : { raw: arguments_[index + 1] ?? "", step: 2 };
}

export function stripShard(arguments_: readonly string[]): ShardArguments {
  const index = findShardIndex(arguments_);
  if (index === -1) return { isSharded: false, fullArguments: arguments_ };
  const token = readShardToken(arguments_, index);
  assertValidShard(token.raw);
  const rest = [...arguments_.slice(0, index), ...arguments_.slice(index + token.step)];
  if (findShardIndex(rest) !== -1) throw new Error("Duplicate shard specification");
  return { isSharded: true, fullArguments: rest };
}

export function shardBrowserMinimum(
  suiteFloor: number,
  fullCount: number,
  shardCount: number,
): number {
  if (fullCount < suiteFloor) {
    throw new Error(`Full browser suite lists ${fullCount} tests, below minimum ${suiteFloor}`);
  }
  if (!Number.isSafeInteger(shardCount) || shardCount <= 0 || shardCount > fullCount) {
    throw new Error(`Invalid shard test count: ${shardCount}`);
  }
  return shardCount;
}

export function isVerified(counts: Counts, minimum: number): boolean {
  return (
    counts.total >= minimum &&
    counts.passed === counts.total &&
    counts.skipped + counts.todo + counts.failed === 0
  );
}
