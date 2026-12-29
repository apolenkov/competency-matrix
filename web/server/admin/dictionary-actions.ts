/**
Changes of the reference books. Past periods and issued results keep their own copies and never change.
*/
import type { Viewer } from "../../../src/logic/review/access.ts";
import type { DictionaryKind } from "../../contract/dictionaries.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { changeLine } from "../review/wording.ts";
import {
  type BookKind,
  BOOKS,
  type Entry,
  type Fields,
  heldUses,
  LIVING,
  scaleSteps,
  writeScaleStep,
} from "../store/books.ts";
import type { Store } from "../store/database.ts";
import { changedPart, writeDecision } from "../store/journal.ts";
import { addTrash } from "../store/trash.ts";
import { onCatalog } from "./catalog-work.ts";

const SCALE_FIXED = "Шкала 0–3 входит в расчёт: ступени можно только переименовать и переставить";
const NO_ENTRY = "Такого значения нет";
const SCALE_TITLE = "Шкала оценок";

const titleOf = (kind: DictionaryKind): string =>
  kind === "scale" ? SCALE_TITLE : BOOKS[kind].title;

export interface EntryInput {
  readonly kind: DictionaryKind;
  /**
  Absent for a new value.
  */
  readonly id?: string | undefined;
  readonly name: string;
  readonly gradeId?: string | null | undefined;
  readonly expectedLevelId?: string | null | undefined;
  readonly fromPoints?: number | undefined;
  readonly about?: string | undefined;
}

export interface EntryTarget {
  readonly kind: DictionaryKind;
  readonly id: string;
}

async function note(store: Store, viewer: Viewer, subject: string): Promise<void> {
  await writeDecision(store, { actorId: viewer.personId, action: "CHANGE_DICTIONARY", subject });
}

async function entryOf(store: Store, kind: BookKind, id: string): Promise<Entry> {
  const rows = await BOOKS[kind].rows(store);
  const entry = rows.find((row) => row.id === id);
  refuseIf(entry === undefined, NO_ENTRY);
  return entry ?? { id, name: "" };
}

function refuseName(rows: readonly { readonly name: string }[], name: string): void {
  refuseIf(name === "", "Введите название");
  refuseIf(
    rows.some((row) => row.name === name),
    "Такое название уже есть",
  );
}

async function refuseThreshold(
  store: Store,
  id: string | undefined,
  fromPoints: number | undefined,
): Promise<void> {
  const levels = await BOOKS.level.rows(store);
  const own = levels.find((level) => level.id === id)?.fromPoints;
  refuseIf(id === undefined && fromPoints === undefined, "Укажите порог уровня");
  if (fromPoints === undefined) return;
  refuseIf(own === 0 && fromPoints !== 0, "Нижний уровень всегда начинается с 0");
  const isTaken = levels.some((level) => level.id !== id && level.fromPoints === fromPoints);
  refuseIf(isTaken, "Такой порог уже занят");
}

async function refuseLinks(store: Store, { gradeId, expectedLevelId }: EntryInput): Promise<void> {
  if (gradeId != null) await entryOf(store, "grade", gradeId);
  if (expectedLevelId != null) await entryOf(store, "level", expectedLevelId);
}

/**
Only the fields the request carries.
*/
function givenOf({ gradeId, expectedLevelId, fromPoints, about }: EntryInput): Partial<Fields> {
  return {
    ...(gradeId !== undefined && { gradeId }),
    ...(expectedLevelId !== undefined && { expectedLevelId }),
    ...(fromPoints !== undefined && { fromPoints }),
    ...(about !== undefined && { about }),
  };
}

/**
What the value holds once the request is written: a book leaves alone the fields it does not have, so the journal
must not tell of them.
*/
function heldAfter(before: Entry, given: Partial<Fields>, name: string): Entry {
  const fields = new Set(Object.keys(before));
  const kept = Object.entries(given).filter(([field]) => fields.has(field));
  return { ...before, ...Object.fromEntries(kept), name };
}

/**
The name behind a link of a value: the grade of a job title, the level of a grade.
*/
async function linkedName(
  store: Store,
  kind: "grade" | "level",
  id: string | null | undefined,
): Promise<string | null> {
  const rows = await BOOKS[kind].rows(store);
  return rows.find((row) => row.id === id)?.name ?? null;
}

const pointsOf = (points: number | undefined): string | null =>
  points === undefined ? null : String(points);

/**
What the change does to the value, in words; empty when it changes nothing.
*/
async function changeOf(store: Store, before: Entry, after: Entry): Promise<string> {
  const gradeOf = ({ gradeId }: Entry) => linkedName(store, "grade", gradeId);
  const levelOf = ({ expectedLevelId }: Entry) => linkedName(store, "level", expectedLevelId);
  return changeLine([
    changedPart("название", before.name, after.name),
    changedPart("обычный грейд", await gradeOf(before), await gradeOf(after)),
    changedPart("ожидаемый уровень", await levelOf(before), await levelOf(after)),
    changedPart("порог", pointsOf(before.fromPoints), pointsOf(after.fromPoints)),
    (before.about ?? "") === (after.about ?? "") ? null : "описание изменено",
  ]);
}

/**
The line of the journal about a value that was there before; empty when nothing has changed.
*/
const changedLine = (title: string, name: string, change: string): string =>
  change === "" ? "" : `${title}: «${name}», ${change}`;

/**
An absent field keeps its value; people hold the name of the assigned level, so it follows a new one.
Gives the line of the journal.
*/
async function writeBook(store: Store, kind: BookKind, input: EntryInput): Promise<string> {
  const book = BOOKS[kind];
  const { id, name } = input;
  const rest = givenOf(input);
  if (id === undefined) {
    const rows = await book.rows(store);
    const position = Math.max(0, ...rows.map((row) => row.position ?? 0)) + 1;
    const empty = { gradeId: null, expectedLevelId: null, fromPoints: 0, about: "" };
    await book.add(store, { ...empty, ...rest, name }, position);
    return `${book.title}: новое значение «${name}»`;
  }
  const before = await entryOf(store, kind, id);
  const change = await changeOf(store, before, heldAfter(before, rest, name));
  const held = kind === "level" ? await book.holders(store, before) : null;
  await book.write(store, id, { ...rest, name });
  if (held !== null) await book.assign(store, held, { id, name });
  return changedLine(book.title, before.name, change);
}

async function renameStep(store: Store, { id, name }: EntryInput): Promise<string> {
  refuseIf(id === undefined, SCALE_FIXED);
  const steps = await scaleSteps(store);
  const step = steps.find(({ value }) => String(value) === id);
  refuseIf(step === undefined, NO_ENTRY);
  refuseName(
    steps.filter(({ value }) => String(value) !== id),
    name,
  );
  await writeScaleStep(store, step?.value ?? 0, name);
  const before = step?.name ?? "";
  return changedLine(SCALE_TITLE, before, changeLine([changedPart("название", before, name)]));
}

async function saveBook(store: Store, kind: BookKind, input: EntryInput): Promise<string> {
  const rows = await BOOKS[kind].rows(store);
  refuseName(
    rows.filter((row) => row.id !== input.id),
    input.name,
  );
  if (kind === "level") await refuseThreshold(store, input.id, input.fromPoints);
  await refuseLinks(store, input);
  return writeBook(store, kind, input);
}

export function saveEntry(client: PrismaClient, viewer: Viewer, input: EntryInput): Promise<void> {
  const entry = { ...input, name: input.name.trim() };
  const { kind } = entry;
  return onCatalog(client, viewer, async (store) => {
    const line = await (kind === "scale" ? renameStep(store, entry) : saveBook(store, kind, entry));
    if (line !== "") await note(store, viewer, line);
  });
}

/**
A grade holds the id of its level and a person the name, so the grades move along with the names.
*/
async function swapLevels(store: Store, first: Entry, second: Entry): Promise<void> {
  const book = BOOKS.level;
  const [ofFirst, ofSecond] = [await book.holders(store, first), await book.holders(store, second)];
  // The live-name index checks each write. The catalog transaction hides this placeholder.
  await book.write(store, first.id, { name: crypto.randomUUID() });
  await book.write(store, second.id, { name: first.name });
  await book.write(store, first.id, { name: second.name });
  await book.assign(store, { people: [], others: ofFirst.others }, { ...second, name: first.name });
  await book.assign(
    store,
    { people: [], others: ofSecond.others },
    { ...first, name: second.name },
  );
}

/**
Levels and steps of the scale trade their names, as the marks and thresholds stay where they are.
*/
async function swap(store: Store, kind: DictionaryKind, [first, second]: Entry[]): Promise<void> {
  if (first === undefined || second === undefined) return;
  if (kind === "scale") {
    await writeScaleStep(store, Number(first.id), second.name);
    await writeScaleStep(store, Number(second.id), first.name);
    return;
  }
  if (kind === "level") {
    await swapLevels(store, first, second);
    return;
  }
  const book = BOOKS[kind];
  await book.place(store, first.id, second.position ?? 0);
  await book.place(store, second.id, first.position ?? 0);
}

async function ordered(store: Store, kind: DictionaryKind): Promise<Entry[]> {
  if (kind !== "scale") return BOOKS[kind].rows(store);
  const steps = await scaleSteps(store);
  return steps.map(({ value, name }) => ({ id: String(value), name }));
}

export function moveEntry(
  client: PrismaClient,
  viewer: Viewer,
  { kind, id, step }: EntryTarget & { readonly step: -1 | 1 },
): Promise<void> {
  return onCatalog(client, viewer, async (store) => {
    const rows = await ordered(store, kind);
    const index = rows.findIndex((row) => row.id === id);
    const pair = [rows[index], rows[index + step]].filter((row) => row !== undefined);
    refuseIf(index === -1 || pair.length === 1, "Дальше двигать некуда");
    await swap(store, kind, pair);
    const places = `место ${String(index + 1)} → ${String(index + 1 + step)}`;
    await note(store, viewer, `${titleOf(kind)}: порядок, «${pair[0]?.name ?? ""}», ${places}`);
  });
}

/**
A used value needs another one for its holders first. Only the living use it, but the replacement goes to the
deleted ones too, so they come back with a value that still stands.
*/
async function deleteBook(
  store: Store,
  actorId: string,
  { kind, id, replacementId }: EntryTarget & { readonly replacementId?: string | undefined },
): Promise<string> {
  const book = BOOKS[kind as BookKind];
  const entry = await entryOf(store, kind as BookKind, id);
  refuseIf(kind === "level" && entry.fromPoints === 0, "Нижний уровень удалить нельзя");
  const held = await book.holders(store, entry);
  // The viewer's own level is not counted here either: with nothing else standing on it nobody is
  // moved, and the viewer keeps its name.
  const living = await book.holders(store, entry, LIVING);
  const isUsed = kind !== "product" && heldUses(kind as BookKind, living, actorId) > 0;
  if (isUsed) {
    refuseIf(replacementId === undefined, `«${entry.name}» используется: выберите замену`);
    refuseIf(replacementId === id, "Замените на другое значение");
    await book.assign(store, held, await entryOf(store, kind as BookKind, replacementId ?? ""));
  }
  await book.setDeleted(store, id, new Date());
  const from = entry.fromPoints ?? null;
  const data = {
    book: kind,
    from,
    people: isUsed ? [...held.people] : [],
    others: [...held.others],
    ...(isUsed && { replacementId }),
  };
  await addTrash(store, { kind: "dictionary", refId: id, name: entry.name, data, actorId });
  return `${book.title}: «${entry.name}»`;
}

export function deleteEntry(
  client: PrismaClient,
  viewer: Viewer,
  target: EntryTarget & { readonly replacementId?: string | undefined },
): Promise<void> {
  const actorId = viewer.personId;
  return onCatalog(client, viewer, async (store) => {
    refuseIf(target.kind === "scale", SCALE_FIXED);
    const subject = await deleteBook(store, actorId, target);
    await writeDecision(store, { actorId, action: "DELETE_ENTRY", subject });
  });
}
