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

export function browserMinimum(environment: NodeJS.ProcessEnv): number {
  const base = environment.MATRIX_URL === undefined ? LOCAL : EXTERNAL;
  return environment.TRAINING_PASSWORD === undefined ? base : base + 2;
}

export function withoutShard(options: readonly string[]): string[] {
  return options.filter(
    (option, index) =>
      option !== "--shard" && !option.startsWith("--shard=") && options[index - 1] !== "--shard",
  );
}

export function shardMinimum(full: number, selected: number, minimum: number): number {
  if (full < minimum || selected < 1 || selected > full) {
    throw new Error(
      `Invalid Playwright list: ${String(selected)} of ${String(full)}, minimum=${String(minimum)}`,
    );
  }
  return selected;
}
