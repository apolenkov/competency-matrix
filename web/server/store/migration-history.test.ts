import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  type AppliedPrismaMigration,
  isPrismaHistoryValid,
  loadMigrations,
  openEmbedded,
} from "./embedded.ts";

const FIRST_SQL = "CREATE TABLE a (id text PRIMARY KEY);\n";
const SECOND_SQL = "CREATE TABLE b (id text PRIMARY KEY);\n";

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function appliedRow(
  name: string,
  checksum: string,
  overrides: Partial<AppliedPrismaMigration> = {},
): AppliedPrismaMigration {
  return {
    migration_name: name,
    checksum,
    started_at: "2027-01-01T00:00:00.000Z",
    finished_at: "2027-01-01T00:00:01.000Z",
    rolled_back_at: null,
    ...overrides,
  };
}

function extractBaselineSql(script: string): string {
  const match = /baseline\(\)\s*\{[\s\S]*?<<'SQL'\n([\s\S]*?)\nSQL/u.exec(script);
  assert.ok(match?.[1], "Expected baseline() SQL heredoc in backup.sh");
  return match[1];
}

function extractPrepareSql(source: string): string {
  const match = /\$queryRaw<AppliedPrismaMigration\[\]>`([\s\S]*?)`/u.exec(source);
  assert.ok(match?.[1], "Expected _prisma_migrations query in prepare.ts");
  return match[1];
}

function fingerprintFromRow(row: unknown): string {
  return Object.values(row as Record<string, string>)[0] ?? "";
}

async function writeMigration(directory: string, name: string, sql: string): Promise<string> {
  await mkdir(path.join(directory, name));
  await writeFile(path.join(directory, name, "migration.sql"), sql);
  return sha256(sql);
}

async function createMigrationsTable(database: Awaited<ReturnType<typeof openEmbedded>>) {
  await database.exec(`
    CREATE TABLE "_prisma_migrations" (
      migration_name text NOT NULL,
      checksum text NOT NULL,
      started_at timestamptz NOT NULL DEFAULT now(),
      finished_at timestamptz,
      rolled_back_at timestamptz
    );
  `);
}

test("loadMigrations ignores lock files and isPrismaHistoryValid verifies full ordered history", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "matrix-migrations-"));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const firstHash = await writeMigration(directory, "0001_init", FIRST_SQL);
  await writeFile(path.join(directory, "migration_lock.toml"), 'provider = "postgresql"\n');

  const single = await loadMigrations(directory);
  const firstRow = appliedRow("0001_init", firstHash);
  assert.deepEqual(single.keys().toArray(), ["0001_init"]);
  assert.equal(isPrismaHistoryValid([firstRow], single), true);
  assert.equal(isPrismaHistoryValid([], single), false);
  assert.equal(isPrismaHistoryValid([], new Map()), false);

  const secondHash = await writeMigration(directory, "0002_second", SECOND_SQL);
  const pair = await loadMigrations(directory);
  assert.deepEqual(pair.keys().toArray(), ["0001_init", "0002_second"]);

  const secondRow = appliedRow("0002_second", secondHash);
  const okPair = [firstRow, secondRow];
  const extraRow = appliedRow("0003_extra", sha256("SELECT 1;"));
  const tamperedRow = appliedRow("0002_second", sha256("tampered"));
  const notStartedRow = appliedRow("0002_second", secondHash, { started_at: null });
  const unfinishedRow = appliedRow("0002_second", secondHash, { finished_at: null });
  const rolledBackRow = appliedRow("0002_second", secondHash, {
    rolled_back_at: "2027-01-01T00:05:00.000Z",
  });

  assert.equal(isPrismaHistoryValid(okPair, pair), true);
  assert.equal(isPrismaHistoryValid([firstRow], pair), false);
  assert.equal(isPrismaHistoryValid([...okPair, extraRow], pair), false);
  assert.equal(isPrismaHistoryValid([secondRow, firstRow], pair), false);
  assert.equal(isPrismaHistoryValid([firstRow, tamperedRow], pair), false);
  assert.equal(isPrismaHistoryValid([firstRow, notStartedRow], pair), false);
  assert.equal(isPrismaHistoryValid([firstRow, unfinishedRow], pair), false);
  assert.equal(isPrismaHistoryValid([firstRow, rolledBackRow], pair), false);
});

test("prepare.ts and backup.sh SQL queries enforce application chronology without hashing timestamps", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "matrix-chronology-"));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const firstHash = await writeMigration(directory, "0001_init", FIRST_SQL);
  const secondHash = await writeMigration(directory, "0002_second", SECOND_SQL);
  const expected = await loadMigrations(directory);

  const prepareSource = await readFile(new URL("../setup/prepare.ts", import.meta.url), "utf8");
  const backupScript = await readFile(new URL("../../deploy/backup.sh", import.meta.url), "utf8");
  const prepareSql = extractPrepareSql(prepareSource);
  const baselineSql = extractBaselineSql(backupScript);

  const database = await openEmbedded();
  t.after(() => database.close());
  await createMigrationsTable(database);

  const inspectScenario = async (
    rows: readonly [string, string, string, string][],
  ): Promise<{ valid: boolean; fingerprint: string }> => {
    await database.exec('DELETE FROM "_prisma_migrations"');
    for (const [name, checksum, startedAt, finishedAt] of rows) {
      await database.query(
        'INSERT INTO "_prisma_migrations" (migration_name, checksum, started_at, finished_at) VALUES ($1, $2, $3, $4)',
        [name, checksum, startedAt, finishedAt],
      );
    }
    const prepareResult = await database.query<AppliedPrismaMigration>(prepareSql);
    const baselineResult = await database.query(baselineSql);
    return {
      valid: isPrismaHistoryValid(prepareResult.rows, expected),
      fingerprint: fingerprintFromRow(baselineResult.rows[0]),
    };
  };

  const forward = await inspectScenario([
    ["0001_init", firstHash, "2027-01-01T00:00:00.000Z", "2027-01-01T00:01:00.000Z"],
    ["0002_second", secondHash, "2027-01-01T00:02:00.000Z", "2027-01-01T00:03:00.000Z"],
  ]);
  assert.equal(forward.valid, true);
  assert.match(forward.fingerprint, /^[0-9a-f]{64}$/u);

  const shiftedForward = await inspectScenario([
    ["0001_init", firstHash, "2027-01-01T10:00:00.000Z", "2027-01-01T10:01:00.000Z"],
    ["0002_second", secondHash, "2027-01-01T10:02:00.000Z", "2027-01-01T10:03:00.000Z"],
  ]);
  assert.equal(shiftedForward.valid, true);
  assert.equal(shiftedForward.fingerprint, forward.fingerprint);

  const equalTimes = await inspectScenario([
    ["0002_second", secondHash, "2027-01-01T05:00:00.000Z", "2027-01-01T05:00:00.000Z"],
    ["0001_init", firstHash, "2027-01-01T05:00:00.000Z", "2027-01-01T05:00:00.000Z"],
  ]);
  assert.equal(equalTimes.valid, true);
  assert.equal(equalTimes.fingerprint, forward.fingerprint);

  const reversedStartedAt = await inspectScenario([
    ["0002_second", secondHash, "2027-01-01T00:00:00.000Z", "2027-01-01T00:01:00.000Z"],
    ["0001_init", firstHash, "2027-01-01T00:02:00.000Z", "2027-01-01T00:03:00.000Z"],
  ]);
  assert.equal(reversedStartedAt.valid, false);
  assert.notEqual(reversedStartedAt.fingerprint, forward.fingerprint);

  const reversedFinishedAt = await inspectScenario([
    ["0002_second", secondHash, "2027-01-01T00:00:00.000Z", "2027-01-01T00:01:00.000Z"],
    ["0001_init", firstHash, "2027-01-01T00:00:00.000Z", "2027-01-01T00:02:00.000Z"],
  ]);
  assert.equal(reversedFinishedAt.valid, false);
  assert.equal(reversedFinishedAt.fingerprint, reversedStartedAt.fingerprint);
});

test("backup.sh baseline SQL computes a deterministic fingerprint across multiple migrations", async (t) => {
  const script = await readFile(new URL("../../deploy/backup.sh", import.meta.url), "utf8");
  const sql = extractBaselineSql(script);
  const database = await openEmbedded();
  t.after(() => database.close());
  await createMigrationsTable(database);

  const hash1 = sha256("one");
  const hash2 = sha256("two");
  const hash2Alt = sha256("two-alt");

  const empty = await database.query(sql);
  assert.equal(empty.rows.length, 0);

  await database.query(
    'INSERT INTO "_prisma_migrations" (migration_name, checksum, started_at, finished_at) VALUES ($1, $2, $3, $4)',
    ["0001_init", hash1, "2027-01-01T00:00:00.000Z", "2027-01-01T00:01:00.000Z"],
  );
  const one = await database.query(sql);
  assert.equal(one.rows.length, 1);
  const oneFingerprint = fingerprintFromRow(one.rows[0]);
  assert.match(oneFingerprint, /^[0-9a-f]{64}$/u);

  await database.query(
    'INSERT INTO "_prisma_migrations" (migration_name, checksum, started_at, finished_at) VALUES ($1, $2, $3, $4)',
    ["0002_second", hash2, "2027-01-01T00:02:00.000Z", "2027-01-01T00:03:00.000Z"],
  );
  const two = await database.query(sql);
  assert.equal(two.rows.length, 1);
  const twoFingerprint = fingerprintFromRow(two.rows[0]);
  assert.match(twoFingerprint, /^[0-9a-f]{64}$/u);
  assert.notEqual(twoFingerprint, oneFingerprint);

  await database.query('UPDATE "_prisma_migrations" SET checksum = $1 WHERE migration_name = $2', [
    hash2Alt,
    "0002_second",
  ]);
  const twoChanged = await database.query(sql);
  assert.notEqual(fingerprintFromRow(twoChanged.rows[0]), twoFingerprint);

  await database.query(
    'UPDATE "_prisma_migrations" SET rolled_back_at = now() WHERE migration_name = $1',
    ["0002_second"],
  );
  const rolledBack = await database.query(sql);
  assert.equal(rolledBack.rows.length, 0);

  await database.query(
    'UPDATE "_prisma_migrations" SET rolled_back_at = NULL, finished_at = NULL WHERE migration_name = $1',
    ["0002_second"],
  );
  const unfinished = await database.query(sql);
  assert.equal(unfinished.rows.length, 0);

  await database.query(
    'UPDATE "_prisma_migrations" SET finished_at = now(), checksum = $1 WHERE migration_name = $2',
    ["short", "0002_second"],
  );
  const shortChecksum = await database.query(sql);
  assert.equal(shortChecksum.rows.length, 0);
});
