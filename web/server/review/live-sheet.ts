import { RATINGS } from "../../contract/sheet.ts";
import type { RestorePreview, SheetEntry } from "../../contract/sheet-history.ts";
import type { PrismaClient, SelfRevision } from "../../generated/client.ts";
import { FOREIGN, Refusal, refuseIf } from "../refusal.ts";
import { noteDraft } from "../store/draft-runs.ts";
import { didChangeDraft } from "../store/drafts.ts";
import { type NewRating, readRatings } from "../store/ratings.ts";
import { previousReview, requireSheetSkills } from "../store/reviews.ts";
import {
  entriesOf,
  GAP,
  latestRevision,
  recordRevision,
  type SheetKey,
} from "../store/self-revisions.ts";
import { compareEntries } from "./history-diff.ts";
import { validEntries } from "./revision-shape.ts";
import { isCompleteSheet } from "./sheet-coverage.ts";
import { isEmployee, onReview, type Target, type Work } from "./work.ts";

const STALE = "Лист изменился в другом окне. Обновите страницу и сравните версии.";
const SAME = "Эта версия уже совпадает с текущей.";
const validMarks = new Set<number | null>(RATINGS);

interface RevisionTarget extends Target {
  readonly expected: string;
}

interface Comparison extends RevisionTarget {
  readonly revisionId: string;
}

interface Sheet extends Work {
  readonly key: SheetKey;
  readonly latest: SelfRevision | null;
  readonly before: readonly SheetEntry[];
}

async function initialEntries({ store, review }: Work): Promise<SheetEntry[]> {
  const answers = await readRatings(store, review.row.id, { self: "all", lead: new Set() });
  const byId = new Map(answers.map((item) => [item.skillId, item]));
  return review.sheet.map(({ id, name }) => {
    const answer = byId.get(id);
    const mark = answer?.value ?? null;
    return {
      skillId: id,
      name,
      value: validMarks.has(mark) ? mark : null,
      note: answer?.note ?? "",
    };
  });
}

async function load(work: Work, target: RevisionTarget): Promise<Sheet> {
  const key = { reviewId: target.reviewId, ownerId: target.viewer.personId };
  const latest = await latestRevision(work.store, key);
  const before = validEntries(latest, [...work.review.sheetIds]) ?? (await initialEntries(work));
  return { ...work, key, latest, before };
}

function checkExpected(sheet: Sheet, expected: string): void {
  refuseIf((sheet.latest?.id ?? "initial") !== expected, STALE);
}

async function clearReadiness(
  sheet: Sheet,
  isComplete: boolean,
  changed: readonly SheetEntry[],
): Promise<void> {
  const skillIds = isComplete
    ? changed.filter((row) => row.value === null).map((row) => row.skillId)
    : [...sheet.review.sheetIds];
  if (skillIds.length === 0) return;
  await sheet.store.rating.updateMany({
    where: {
      reviewId: sheet.key.reviewId,
      side: "SELF",
      sentAt: { not: null },
      skillId: { in: skillIds },
    },
    data: { sentAt: null },
  });
}

/**
A discussion or an issued result keeps its original answers. Later personal edits stay in the journal.
*/
async function updateAnswers(
  sheet: Sheet,
  entries: readonly SheetEntry[],
  changed: readonly SheetEntry[],
): Promise<void> {
  const { store, review, key } = sheet;
  if (review.facts.isIssued || review.facts.isTalkOpen) return;
  const author = { reviewId: key.reviewId, authorId: key.ownerId, side: "SELF" } as const;
  const isComplete = isCompleteSheet(review.facts.skillIds, entries);
  await clearReadiness(sheet, isComplete, changed);
  for (const { skillId, value, note } of changed) {
    await didChangeDraft(store, author, { skillId, value, note, cannotRate: false });
  }
  if (isComplete) {
    const where = {
      reviewId: key.reviewId,
      side: author.side,
      skillId: { in: [...review.sheetIds] },
    };
    await store.rating.updateMany({
      where: { ...where, sentAt: null, value: { in: [...RATINGS] }, cannotRate: false },
      data: { sentAt: new Date(), authorId: key.ownerId },
    });
  }
  await noteDraft(
    store,
    author,
    changed.map(({ skillId }) => skillId),
  );
}

interface Change {
  readonly entries: readonly SheetEntry[];
  readonly requestId: string;
  readonly kind?: "restore";
  readonly sourceId?: string;
  readonly sourceReviewId?: string;
  readonly requestData: string;
}

async function save(sheet: Sheet, input: Change) {
  const { key, store, before, latest } = sheet;
  const changes = compareEntries(before, input.entries);
  if (changes === null) throw new Refusal(GAP);
  const ids = changes.map(({ skillId }) => skillId);
  if (ids.length === 0) return { ids, revisionId: latest?.id ?? "initial" };
  if (latest === null) {
    await recordRevision(store, { ...key, kind: "start", entries: before });
  }
  await updateAnswers(
    sheet,
    input.entries,
    changes.map(({ after }) => after),
  );
  const kind = input.kind ?? "edit";
  const revision = await recordRevision(store, { ...key, ...input, kind });
  return { ids, revisionId: revision.id };
}

function patched(sheet: Sheet, ratings: readonly NewRating[]): SheetEntry[] {
  const byId = new Map(ratings.map((patch) => [patch.skillId, patch]));
  refuseIf(byId.size !== ratings.length, "Один навык указан дважды");
  requireSheetSkills(sheet.review, byId.keys().toArray());
  return sheet.before.map((item) => {
    const patch = byId.get(item.skillId);
    if (patch === undefined) return item;
    refuseIf(patch.cannotRate === true, "Себе нужно поставить оценку");
    const value = patch.value === undefined ? item.value : patch.value;
    refuseIf(value !== null && !validMarks.has(value), "Выберите оценку от 0 до 3");
    return { ...item, value, note: patch.note ?? item.note };
  });
}

interface Written {
  readonly ids: string[];
  readonly revisionId: string;
}
// Look up the original receipt before comparing with the current revision.
async function replay(
  sheet: Sheet,
  requestId: string,
  requestData: string,
): Promise<Written | null> {
  const row = await sheet.store.selfRevision.findUnique({
    where: { reviewId_requestId: { reviewId: sheet.key.reviewId, requestId } },
    select: { id: true, ownerId: true, requestData: true },
  });
  if (row === null) return null;
  refuseIf(row.ownerId !== sheet.key.ownerId || row.requestData !== requestData, STALE);
  return { ids: [], revisionId: row.id };
}

export function saveOwn(
  client: PrismaClient,
  target: RevisionTarget,
  { requestId, ratings }: { readonly requestId: string; readonly ratings: readonly NewRating[] },
): Promise<Written> {
  return onReview(client, { ...target, allowed: isEmployee }, async (work) => {
    const sheet = await load(work, target);
    const requestData = JSON.stringify([
      "edit",
      target.expected,
      ratings.map(({ skillId, value, note, cannotRate }) => ({ skillId, value, note, cannotRate })),
    ]);
    const previousWrite = await replay(sheet, requestId, requestData);
    if (previousWrite !== null) return previousWrite;
    checkExpected(sheet, target.expected);
    return save(sheet, { requestId, requestData, entries: patched(sheet, ratings) });
  });
}

async function fillBlanks(sheet: Sheet, reviewId: string): Promise<SheetEntry[]> {
  const from = await sheet.store.rating.findMany({
    where: {
      reviewId,
      side: "SELF",
      cannotRate: false,
      sentAt: { not: null },
      value: { in: [...RATINGS] },
    },
    select: { skillId: true, value: true },
  });
  const values = new Map(from.map(({ skillId, value }) => [skillId, value]));
  return sheet.before.map((item) => ({
    ...item,
    value: item.value ?? values.get(item.skillId) ?? null,
  }));
}

export function fillPrevious(
  client: PrismaClient,
  target: RevisionTarget,
  requestId: string,
): Promise<Written> {
  return onReview(client, { ...target, allowed: isEmployee }, async (work) => {
    const sheet = await load(work, target);
    const requestData = JSON.stringify(["copy", target.expected]);
    const previousWrite = await replay(sheet, requestId, requestData);
    if (previousWrite !== null) return previousWrite;
    checkExpected(sheet, target.expected);
    const previous = await previousReview(work.store, work.review);
    if (previous === null) return { revisionId: target.expected, ids: [] };
    const entries = await fillBlanks(sheet, previous.id);
    return save(sheet, { entries, requestId, requestData, sourceReviewId: previous.id });
  });
}

async function compare(sheet: Sheet, target: Comparison): Promise<RestorePreview> {
  checkExpected(sheet, target.expected);
  const where = { ...sheet.key, id: target.revisionId };
  const row = await sheet.store.selfRevision.findFirst({ where });
  if (row === null) throw new Refusal(FOREIGN);
  const entries = entriesOf(row);
  const changes = entries === null ? null : compareEntries(sheet.before, entries);
  const problem = changes === null ? GAP : null;
  return { revisionId: row.id, expected: target.expected, changes: changes ?? [], problem };
}

export function compareOwn(client: PrismaClient, target: Comparison): Promise<RestorePreview> {
  return onReview(client, { ...target, allowed: isEmployee }, async (work) =>
    compare(await load(work, target), target),
  );
}

export function restoreOwn(
  client: PrismaClient,
  target: Comparison,
  requestId: string,
): Promise<Written> {
  return onReview(client, { ...target, allowed: isEmployee }, async (work) => {
    const sheet = await load(work, target);
    const requestData = JSON.stringify(["restore", target.expected, target.revisionId]);
    const previousWrite = await replay(sheet, requestId, requestData);
    if (previousWrite !== null) return previousWrite;
    const preview = await compare(sheet, target);
    if (preview.problem !== null) throw new Refusal(preview.problem);
    refuseIf(preview.changes.length === 0, SAME);
    const entries = patched(
      sheet,
      preview.changes.map(({ after }) => after),
    );
    return save(sheet, {
      entries,
      requestId,
      requestData,
      kind: "restore",
      sourceId: preview.revisionId,
    });
  });
}
