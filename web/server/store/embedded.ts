import { createHash } from "node:crypto";
// PostgreSQL inside the process: development, tests and the training mode on one computer.
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";

/**
Without a folder the database lives in memory.
*/
export async function openEmbedded(folder?: string): Promise<PGlite> {
  if (folder === undefined) return PGlite.create();
  await mkdir(path.dirname(folder), { recursive: true });
  return PGlite.create(folder);
}

export interface MigrationFile {
  readonly name: string;
  readonly sql: string;
  readonly checksum: string;
}

export interface AppliedPrismaMigration {
  readonly migration_name: string;
  readonly checksum: string;
  readonly started_at: Date | string | null;
  readonly finished_at: Date | string | null;
  readonly rolled_back_at: Date | string | null;
}

export async function loadMigrations(folder: string): Promise<ReadonlyMap<string, MigrationFile>> {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .toSorted((a, b) => a.localeCompare(b));
  const changes = new Map<string, MigrationFile>();
  for (const name of files) {
    const sql = await readFile(path.join(folder, name, "migration.sql"), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    changes.set(name, { name, sql, checksum });
  }
  return changes;
}

const HISTORY = 'SELECT "name", "checksum" FROM "embedded_migrations" ORDER BY "name"';
interface Applied {
  name: string;
  checksum: string;
}

function isConsistent(applied: Applied[], changes: ReadonlyMap<string, MigrationFile>): boolean {
  const names = changes.keys().toArray();
  return applied.every(
    ({ name, checksum }, index) =>
      names[index] === name && changes.get(name)?.checksum === checksum,
  );
}

export function isPrismaHistoryValid(
  applied: readonly AppliedPrismaMigration[],
  expected: ReadonlyMap<string, MigrationFile>,
): boolean {
  const ordered = expected.values().toArray();
  if (ordered.length === 0 || applied.length !== ordered.length) return false;
  return ordered.every((migration, index) => {
    const row = applied[index];
    return (
      row?.migration_name === migration.name &&
      row.checksum === migration.checksum &&
      row.started_at !== null &&
      row.finished_at !== null &&
      row.rolled_back_at === null
    );
  });
}

export async function hasOnlyKnownMigrations(database: PGlite, folder: string): Promise<boolean> {
  const changes = await loadMigrations(folder);
  try {
    const { rows } = await database.query<Applied>(HISTORY);
    return rows.length > 0 && isConsistent(rows, changes);
  } catch {
    return false;
  }
}

// A transaction holds the journal lock through the schema change and its receipt.
export async function applyMigrations(database: PGlite, folder: string): Promise<void> {
  const changes = await loadMigrations(folder);
  await database.transaction(async (transaction) => {
    await transaction.exec(
      'CREATE TABLE IF NOT EXISTS "embedded_migrations" ("name" TEXT PRIMARY KEY, "checksum" TEXT NOT NULL)',
    );
    await transaction.exec('LOCK TABLE "embedded_migrations" IN EXCLUSIVE MODE');
    const { rows } = await transaction.query<Applied>(HISTORY);
    if (!isConsistent(rows, changes)) throw new Error("Migration history mismatch");
    for (const [name, { sql, checksum }] of [...changes].slice(rows.length)) {
      await transaction.exec(sql);
      await transaction.query(
        'INSERT INTO "embedded_migrations" ("name", "checksum") VALUES ($1, $2)',
        [name, checksum],
      );
    }
  });
}
