// Test reports must prove that all expected tests ran, not only that the runner exited zero.
export interface Counts {
  total: number;
  passed: number;
  skipped: number;
  todo: number;
  failed: number;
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
  if (parsed.errors !== undefined && (!Array.isArray(parsed.errors) || parsed.errors.length > 0)) {
    throw new Error("Playwright reported errors");
  }
  const { stats } = parsed;
  const passed = count(stats.expected);
  const failed = count(stats.unexpected) + count(stats.flaky);
  const skipped = count(stats.skipped);
  return { total: passed + failed + skipped, passed, failed, skipped, todo: 0 };
}

export function isVerified(counts: Counts, minimum: number): boolean {
  return (
    counts.total >= minimum &&
    counts.passed === counts.total &&
    counts.skipped + counts.todo + counts.failed === 0
  );
}

const LOCAL = 325;
const EXTERNAL = 322;
const SHARD_SPEC = /^([1-9]\d*)\/([1-9]\d*)$/u;

export function browserMinimum(environment: NodeJS.ProcessEnv): number {
  const base = environment.MATRIX_URL === undefined ? LOCAL : EXTERNAL;
  return environment.TRAINING_PASSWORD === undefined ? base : base + 2;
}

function assertValidShard(raw: string): void {
  const match = SHARD_SPEC.exec(raw);
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (match === null || current > total) throw new Error(`Invalid shard specification: ${raw}`);
}

function shardIndices(options: readonly string[]): number[] {
  const indices: number[] = [];
  for (const [index, option] of options.entries()) {
    if (option === "--shard" || option.startsWith("--shard=")) indices.push(index);
  }
  return indices;
}

export function withoutShard(options: readonly string[]): string[] {
  const indices = shardIndices(options);
  if (indices.length === 0) return [...options];
  if (indices.length > 1) throw new Error("Duplicate shard specification");
  const index = indices[0] ?? 0;
  const option = options[index] ?? "";
  const isInline = option.startsWith("--shard=");
  assertValidShard(isInline ? option.slice("--shard=".length) : (options[index + 1] ?? ""));
  return [...options.slice(0, index), ...options.slice(index + (isInline ? 1 : 2))];
}

export function shardMinimum(full: number, selected: number, minimum: number): number {
  if (full < minimum || selected < 1 || selected > full) {
    throw new Error(
      `Invalid Playwright list: ${String(selected)} of ${String(full)}, minimum=${String(minimum)}`,
    );
  }
  return selected;
}
