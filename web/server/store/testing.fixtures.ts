import { PrismaPGlite } from "pglite-prisma-adapter";

import { PrismaClient } from "../../generated/client.ts";
import { applyMigrations, openEmbedded } from "./embedded.ts";

const MIGRATIONS = new URL("../../prisma/migrations/", import.meta.url).pathname;

export interface TestDatabase {
  readonly embedded: Awaited<ReturnType<typeof openEmbedded>>;
  readonly client: PrismaClient;
  readonly close: () => Promise<void>;
}

/**
An empty database in memory with every migration applied.
*/
export async function openTestDatabase(): Promise<TestDatabase> {
  const embedded = await openEmbedded();
  await applyMigrations(embedded, MIGRATIONS);
  const client = new PrismaClient({ adapter: new PrismaPGlite(embedded) });
  return {
    client,
    embedded,
    close: async () => {
      await client.$disconnect();
      await embedded.close();
    },
  };
}

/**
For the tests of the routes: they read the settings and the shared connection by themselves.
*/
export async function openRouteDatabase(
  environment: Readonly<Record<string, string>>,
): Promise<TestDatabase> {
  const database = await openTestDatabase();
  Object.assign(globalThis, { matrixDatabase: Promise.resolve(database.client) });
  Object.assign(process.env, environment);
  return database;
}
