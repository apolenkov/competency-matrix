import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaPGlite } from "pglite-prisma-adapter";

import { type Prisma, PrismaClient } from "../../generated/client.ts";
import { readSettings, type Settings } from "../settings.ts";
import { openEmbedded } from "./embedded.ts";

/**
The client itself or an open transaction.
*/
export type Store = Prisma.TransactionClient;

const TRANSACTION = { maxWait: 5000, timeout: 15_000 };

export async function connect(settings: Settings): Promise<PrismaClient> {
  const { databaseUrl, trainingFolder } = settings;
  return new PrismaClient({
    adapter:
      databaseUrl === undefined
        ? new PrismaPGlite(await openEmbedded(trainingFolder))
        : new PrismaPg({ connectionString: databaseUrl }),
  });
}

/**
The mode is written in the database too, so the training sign-in never meets live ratings.
*/
export async function checkMode(client: PrismaClient, mode: Settings["mode"]): Promise<void> {
  const installation = await client.installation.findUnique({ where: { id: 1 } });
  if (installation?.mode === mode) return;
  await client.$disconnect();
  throw new Error(`The database is ${installation?.mode ?? "not prepared"}, APP_MODE is ${mode}`);
}

async function open(): Promise<PrismaClient> {
  const settings = readSettings();
  const client = await connect(settings);
  await checkMode(client, settings.mode);
  return client;
}

// Next.js builds pages and routes apart, so a module variable would open the folder twice.
const shared = globalThis as typeof globalThis & { matrixDatabase?: Promise<PrismaClient> };

/**
A failed opening is forgotten, so the next request tries again.
*/
async function openOrForget(): Promise<PrismaClient> {
  try {
    return await open();
  } catch (error) {
    delete shared.matrixDatabase;
    throw error;
  }
}

export function database(): Promise<PrismaClient> {
  shared.matrixDatabase ??= openOrForget();
  return shared.matrixDatabase;
}

/**
Which rows a reader has asked for, and how many of them at most.
*/
export interface Selection<T> {
  readonly chosen: T;
  readonly most: number;
}

/**
For a reading that decides what may be shown and then shows it: every query sees the database of one moment, so a
change of the reviewer in between gives nothing away. A lock, if any, is taken first.
*/
export function inSnapshot<T>(
  client: PrismaClient,
  work: (store: Store) => Promise<T>,
): Promise<T> {
  return client.$transaction(work, { ...TRANSACTION, isolationLevel: "RepeatableRead" });
}

export function inTransaction<T>(
  client: PrismaClient,
  work: (store: Store) => Promise<T>,
): Promise<T> {
  return client.$transaction(work, TRANSACTION);
}
