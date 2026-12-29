// Loads a matrix workbook into a separate local PGlite database outside the repository.
import { readdir, realpath, rm, stat } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { PrismaPGlite } from "pglite-prisma-adapter";

import { errorCode, isPresent, runCommand } from "../../../src/io/output.ts";
import { readUnifiedWorkbook } from "../../../src/io/unified-import.ts";
import {
  type LoadedWorkbookRecords,
  type LoadSummary,
  workbookToRecords,
} from "../../../src/io/web-records.ts";
import type { MatrixData } from "../../../src/logic/unified-model.ts";
import { PrismaClient } from "../../generated/client.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { applyMigrations, hasOnlyKnownMigrations, openEmbedded } from "../store/embedded.ts";
import { readRecords, writeRecords } from "../store/load-records.ts";
import { VERIFY_FAILED, verifyStoredBook } from "./load-check.ts";

const MIGRATIONS = new URL("../../prisma/migrations/", import.meta.url).pathname;
const LOAD_REFUSED = "Загрузка отклонена: ";
const REPLACE_REFUSED = "--replace отклонён: база не создана загрузчиком книги.";
const DATABASE_UNAVAILABLE = "Каталог базы недоступен.";
const INSIDE_REPOSITORY = "Каталог базы должен лежать вне репозитория.";
const HELP = "pnpm load:book --input книга.xlsx --database /путь/вне/репозитория [--replace]";
const OPTIONS = {
  input: { type: "string" },
  database: { type: "string" },
  replace: { type: "boolean" },
  help: { type: "boolean" },
} as const;

interface LoadArguments {
  readonly input: string | undefined;
  readonly database: string | undefined;
  readonly replace: boolean;
  readonly isHelp: boolean;
}

interface StoreTarget {
  readonly folder: string;
  readonly replace: boolean;
}

type FolderState = "absent" | "empty" | "filled";

function readLoadArguments(argv: readonly string[]): LoadArguments {
  try {
    const { values } = parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: false });
    return {
      input: values.input,
      database: values.database,
      replace: values.replace === true,
      isHelp: values.help === true,
    };
  } catch (error) {
    throw new Error(HELP, { cause: error });
  }
}

async function nearestReal(target: string): Promise<string> {
  const missing: string[] = [];
  let current = path.resolve(target);
  while (!(await isPresent(current))) {
    missing.unshift(path.basename(current));
    current = path.dirname(current);
  }
  return path.join(await realpath(current), ...missing);
}

async function hasGitAncestor(target: string): Promise<boolean> {
  let current = target;
  while (!(await isPresent(path.join(current, ".git")))) {
    const parent = path.dirname(current);
    if (parent === current) return false;
    current = parent;
  }
  return true;
}

async function assertOutsideRepository(folder: string): Promise<string> {
  try {
    const resolved = path.resolve(folder);
    const realFolder = await nearestReal(resolved);
    if (await hasGitAncestor(realFolder)) throw new Error(INSIDE_REPOSITORY);
    return resolved;
  } catch (error) {
    if (error instanceof Error && error.message === INSIDE_REPOSITORY) throw error;
    throw new Error(DATABASE_UNAVAILABLE, { cause: error });
  }
}

async function statOrNull(folder: string) {
  try {
    return await stat(folder);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return null;
    throw new Error(DATABASE_UNAVAILABLE, { cause: error });
  }
}

async function isFilled(folder: string): Promise<boolean> {
  try {
    const entries = await readdir(folder);
    return entries.length > 0;
  } catch (error) {
    throw new Error(DATABASE_UNAVAILABLE, { cause: error });
  }
}

async function folderState(folder: string): Promise<FolderState> {
  const info = await statOrNull(folder);
  if (info === null) return "absent";
  if (!info.isDirectory()) throw new Error("Каталог базы занят файлом.");
  return (await isFilled(folder)) ? "filled" : "empty";
}

async function assertLoaderFolder(folder: string): Promise<void> {
  const [version, base, control] = await Promise.all([
    statOrNull(path.join(folder, "PG_VERSION")),
    statOrNull(path.join(folder, "base")),
    statOrNull(path.join(folder, "global", "pg_control")),
  ]);
  if (!version?.isFile() || !base?.isDirectory() || !control?.isFile()) {
    throw new Error(REPLACE_REFUSED);
  }
}

function requiredArguments(arguments_: LoadArguments): { input: string; database: string } {
  if (arguments_.input === undefined || arguments_.database === undefined) throw new Error(HELP);
  return { input: arguments_.input, database: arguments_.database };
}

async function readBook(file: string): Promise<MatrixData> {
  try {
    return await readUnifiedWorkbook(path.resolve(file));
  } catch (error) {
    throw new Error("Книга не прочитана или отклонена.", { cause: error });
  }
}

function toRecords(book: MatrixData): LoadedWorkbookRecords {
  try {
    const records = workbookToRecords(book);
    if (records.periods.length === 0) throw new Error(`${LOAD_REFUSED}периодов: 0`);
    return records;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(LOAD_REFUSED)) throw error;
    throw new Error(`${LOAD_REFUSED}данные книги не прошли проверку`, { cause: error });
  }
}

function snapshotCounts(store: Store, present: ReadonlySet<string>) {
  return [
    present.has("SelfRevision") ? store.selfRevision.count() : 0,
    present.has("PeriodCheckpoint") ? store.periodCheckpoint.count() : 0,
  ];
}

async function hasOtherRows(store: Store): Promise<boolean> {
  const tables = await store.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_name IN ('Team', 'SelfRead', 'Sending', 'DraftRun', 'SelfRevision', 'PeriodCheckpoint')
  `;
  const present = new Set(tables.map(({ name }) => name));
  const counts = await Promise.all([
    store.session.count(),
    store.samlRequest.count(),
    store.ratingChange.count(),
    store.adminUndo.count(),
    store.reconsideration.count(),
    store.issuedResult.count(),
    store.resultReceipt.count(),
    store.auditEvent.count(),
    present.has("Team") ? store.team.count() : 0,
    present.has("SelfRead") ? store.selfRead.count() : 0,
    present.has("Sending") ? store.sending.count() : 0,
    present.has("DraftRun") ? store.draftRun.count() : 0,
    ...snapshotCounts(store, present),
  ]);
  return counts.some((count) => count > 0);
}

async function assertReplaceable(store: Store): Promise<void> {
  if (
    (await store.installation.count()) > 0 ||
    (await store.person.count({ where: { bookId: null } })) > 0 ||
    (await hasOtherRows(store))
  )
    throw new Error(REPLACE_REFUSED);
}

async function prepareDatabase(
  embedded: Awaited<ReturnType<typeof openEmbedded>>,
  client: PrismaClient,
  isReplace: boolean,
): Promise<void> {
  if (isReplace) {
    if (!(await hasOnlyKnownMigrations(embedded, MIGRATIONS))) throw new Error(REPLACE_REFUSED);
    await inTransaction(client, assertReplaceable);
  }
  await applyMigrations(embedded, MIGRATIONS);
}

async function withDatabase<T>(
  folder: string,
  isReplace: boolean,
  work: (store: Store) => Promise<T>,
): Promise<T> {
  const embedded = await openEmbedded(folder);
  try {
    const client = new PrismaClient({ adapter: new PrismaPGlite(embedded) });
    try {
      // The embedded database has one owner. Reject foreign data before any schema change.
      await prepareDatabase(embedded, client, isReplace);
      return await inTransaction(client, work);
    } finally {
      await client.$disconnect();
    }
  } finally {
    await embedded.close();
  }
}

function isPlannedRefusal(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message.startsWith(VERIFY_FAILED) || error.message.startsWith(REPLACE_REFUSED))
  );
}

async function storeAndVerify(
  book: MatrixData,
  records: LoadedWorkbookRecords,
  target: StoreTarget,
): Promise<void> {
  try {
    await withDatabase(target.folder, target.replace, async (store) => {
      await writeRecords(store, records, target.replace);
      verifyStoredBook(book, records, await readRecords(store));
    });
  } catch (error) {
    if (isPlannedRefusal(error)) throw error;
    throw new Error("Запись в локальную базу не выполнена: изменения отменены.", {
      cause: error,
    });
  }
}

function positionsText(positions: readonly number[]): string {
  const list = positions.join(", ");
  return positions.length === 1 ? `позиция ${list}` : `позиции ${list}`;
}

function summaryText(summary: LoadSummary): string {
  const base = `без роли: ${summary.peopleWithoutRole}; потеряно источников: ${summary.lostSources}`;
  const warning =
    `${base}; самооценок со строками без метки: ${summary.selfUnlabeledNotes} ` +
    `(${positionsText(summary.selfUnlabeledNotePositions)}) — проверьте до показа людям`;
  return summary.selfUnlabeledNotes === 0 ? base : warning;
}

function loadedMessage(records: LoadedWorkbookRecords): string {
  const ratings = records.ratings.filter(({ value }) => value !== null).length;
  const notes = records.ratings.filter(({ note }) => note !== "").length;
  return (
    `Загружено: сотрудников: ${records.persons.length}; периодов: ${records.periods.length}; ` +
    `проверок: ${records.reviews.length}; оценок: ${ratings}; примечаний: ${notes}; ` +
    `${summaryText(records.summary)}.`
  );
}

interface FolderTarget {
  readonly folder: string;
  readonly state: FolderState;
}

async function prepareFolder(database: string, isReplace: boolean): Promise<FolderTarget> {
  const folder = await assertOutsideRepository(database);
  const state = await folderState(folder);
  if (state === "filled" && !isReplace) {
    throw new Error("Каталог базы уже непустой: нужен ключ --replace.");
  }
  if (state === "filled") await assertLoaderFolder(folder);
  return { folder, state };
}

async function removeNewFolder(folder: string): Promise<void> {
  try {
    await rm(folder, { recursive: true, force: true });
  } catch {
    // The original failure is reported instead of a cleanup error.
  }
}

async function runLoad(arguments_: LoadArguments): Promise<void> {
  if (arguments_.isHelp) {
    console.log(HELP);
    return;
  }
  const { input, database } = requiredArguments(arguments_);
  const { folder, state } = await prepareFolder(database, arguments_.replace);
  const book = await readBook(input);
  const records = toRecords(book);
  try {
    await storeAndVerify(book, records, { folder, replace: state === "filled" });
  } catch (error) {
    if (state === "absent") await removeNewFolder(folder);
    throw error;
  }
  console.log(loadedMessage(records));
}

async function main(): Promise<void> {
  const arguments_ = readLoadArguments(process.argv.slice(2));
  await runLoad(arguments_);
}

await runCommand(main);
