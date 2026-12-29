// Runs before the application: brings the database up to date and fills the training one.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { PrismaPGlite } from "pglite-prisma-adapter";

import { PrismaClient } from "../../generated/client.ts";
import { readSettings, type Settings } from "../settings.ts";
import { refreshCatalog } from "../store/catalog-seed.ts";
import { checkMode, connect } from "../store/database.ts";
import { applyMigrations, openEmbedded } from "../store/embedded.ts";
import { fillDemo } from "../training/hr.ts";
import { prepareWork } from "./work.ts";

const MIGRATIONS = new URL("../../prisma/migrations/", import.meta.url).pathname;

interface Prepared {
  readonly client: PrismaClient;
  readonly close: () => Promise<void>;
}

async function verified(client: PrismaClient): Promise<Prepared> {
  try {
    const sql = await readFile(`${MIGRATIONS}0001_init/migration.sql`);
    const digest = createHash("sha256").update(sql).digest("hex");
    const rows = await client.$queryRaw<{ valid: boolean }[]>`
        SELECT count(*) = 1 AND bool_and(migration_name = '0001_init'
          AND checksum = ${digest} AND finished_at IS NOT NULL AND rolled_back_at IS NULL) AS valid
        FROM "_prisma_migrations"`;
    if (!rows[0]?.valid) throw new Error("Incompatible database migration");
    return { client, close: () => client.$disconnect() };
  } catch (error) {
    await client.$disconnect();
    throw error;
  }
}

async function openPrepared(settings: Settings): Promise<Prepared> {
  // On a server `prisma migrate deploy` has already run.
  if (settings.databaseUrl !== undefined) {
    const client = await connect(settings);
    return verified(client);
  }
  const embedded = await openEmbedded(settings.trainingFolder);
  await applyMigrations(embedded, MIGRATIONS);
  const client = new PrismaClient({ adapter: new PrismaPGlite(embedded) });
  // The adapter leaves the database open, and an unclosed folder blocks the next start.
  const close = async (): Promise<void> => {
    await client.$disconnect();
    await embedded.close();
  };
  return { client, close };
}

const settings = readSettings();
const { client, close } = await openPrepared(settings);
await (settings.mode === "TRAINING"
  ? fillDemo(client)
  : prepareWork(client, settings.firstAdminEmail, settings.saml !== undefined));
await checkMode(client, settings.mode);
await refreshCatalog(client);
await close();
