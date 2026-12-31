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
    finished_at: "2027-01-01T00:00:00.000Z",
    rolled_back_at: null,
    ...overrides,
  };
}

function extractBaselineSql(script: string): string {
  const match = /baseline\(\)\s*\{[\s\S]*?<<'SQL'\n([\s\S]*?)\nSQL/u.exec(script);
  assert.ok(match?.[1], "Expected baseline() SQL heredoc in backup.sh");
  return match[1];
}

function fingerprintFromRow(row: unknown): string {
  return Object.values(row as Record<string, string>)[0] ?? "";
}

test("loadMigrations ignores lock files and isPrismaHistoryValid verifies full ordered history", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "matrix-migrations-"));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const firstSql = "CREATE TABLE a (id text PRIMARY KEY);\n";
  const secondSql = "CREATE TABLE b (id text PRIMARY KEY);\n";
  const firstHash = sha256(firstSql);
  const secondHash = sha256(secondSql);

  await mkdir(path.join(directory, "0001_init"));
  await writeFile(path.join(directory, "0001_init", "migration.sql"), firstSql);
  await writeFile(path.join(directory, "migration_lock.toml"), 'provider = "postgresql"\n');

  const single = await loadMigrations(directory);
  const firstRow = appliedRow("0001_init", firstHash);
  assert.deepEqual(single.keys().toArray(), ["0001_init"]);
  assert.equal(isPrismaHistoryValid([firstRow], single), true);
  assert.equal(isPrismaHistoryValid([], single), false);
  assert.equal(isPrismaHistoryValid([], new Map()), false);

  await mkdir(path.join(directory, "0002_second"));
  await writeFile(path.join(directory, "0002_second", "migration.sql"), secondSql);
  const pair = await loadMigrations(directory);
  assert.deepEqual(pair.keys().toArray(), ["0001_init", "0002_second"]);

  const secondRow = appliedRow("0002_second", secondHash);
  const okPair = [firstRow, secondRow];
  const extraRow = appliedRow("0003_extra", sha256("SELECT 1;"));
  const tamperedRow = appliedRow("0002_second", sha256("tampered"));
  const unfinishedRow = appliedRow("0002_second", secondHash, { finished_at: null });
  const rolledBackRow = appliedRow("0002_second", secondHash, {
    rolled_back_at: "2027-01-01T00:05:00.000Z",
  });

  assert.equal(isPrismaHistoryValid(okPair, pair), true);
  assert.equal(isPrismaHistoryValid([firstRow], pair), false);
  assert.equal(isPrismaHistoryValid([...okPair, extraRow], pair), false);
  assert.equal(isPrismaHistoryValid([secondRow, firstRow], pair), false);
  assert.equal(isPrismaHistoryValid([firstRow, tamperedRow], pair), false);
  assert.equal(isPrismaHistoryValid([firstRow, unfinishedRow], pair), false);
  assert.equal(isPrismaHistoryValid([firstRow, rolledBackRow], pair), false);
});

test("backup.sh baseline SQL computes a deterministic fingerprint across multiple migrations", async (t) => {
  const script = await readFile(new URL("../../deploy/backup.sh", import.meta.url), "utf8");
  const sql = extractBaselineSql(script);
  const database = await openEmbedded();
  t.after(() => database.close());

  await database.exec(`
    CREATE TABLE "_prisma_migrations" (
      migration_name text NOT NULL,
      checksum text NOT NULL,
      finished_at timestamptz,
      rolled_back_at timestamptz
    );
  `);

  const hash1 = sha256("one");
  const hash2 = sha256("two");
  const hash2Alt = sha256("two-alt");

  const empty = await database.query(sql);
  assert.equal(empty.rows.length, 0);

  await database.query(
    'INSERT INTO "_prisma_migrations" (migration_name, checksum, finished_at) VALUES ($1, $2, now())',
    ["0001_init", hash1],
  );
  const one = await database.query(sql);
  assert.equal(one.rows.length, 1);
  const oneFingerprint = fingerprintFromRow(one.rows[0]);
  assert.match(oneFingerprint, /^[0-9a-f]{64}$/u);

  await database.query(
    'INSERT INTO "_prisma_migrations" (migration_name, checksum, finished_at) VALUES ($1, $2, now())',
    ["0002_second", hash2],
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
