import type {
  LeadSheet,
  LeadSkill,
  Rating,
  RatingChange,
  SaveState,
  SelfSheet,
} from "../../contract/sheet.ts";
import { compareRows, orderedTopics } from "./topic-groups.ts";

/**
Both screens work with this shape; a self-rating has the lead fields empty.
*/
export type Item = LeadSkill;

export type Patch = Partial<Pick<Item, "value" | "note" | "cannotRate">>;

export type Drafts = ReadonlyMap<string, Patch>;

/**
A draft field that the fresh data already shows goes away, so the screen does not change.
*/
export function pruneDrafts(drafts: Drafts, received: readonly Item[]): Drafts {
  const byId = new Map(received.map((item) => [item.id, new Map(Object.entries(item))]));
  const left = [...drafts].map(([skillId, patch]) => {
    const shown = byId.get(skillId);
    // A cleared override shows the lead's number. A later mark or refusal must stay local.
    const isCleared = shown?.get("clearedToLead") === true && patch.cannotRate !== true;
    const fields = Object.entries(patch).filter(([field, value]) => {
      const isBlank = isCleared && field === "value" && value === null;
      return !isBlank && shown?.get(field) !== value;
    });
    return [skillId, Object.fromEntries(fields) as Patch] as const;
  });
  return new Map(left.filter(([, patch]) => Object.keys(patch).length > 0));
}

type ProgressItem = SelfSheet["skills"][number] & { readonly cannotRate?: boolean };

export function isAnswered(item: ProgressItem): boolean {
  return item.value !== null || (item.cannotRate === true && item.note.trim() !== "");
}

/*
The words of the four steps, short for the axis and whole for a hint.
*/
export const LEVEL_SHORT: Readonly<Record<Rating, string>> = {
  0: "Не знаю",
  1: "1",
  2: "2",
  3: "3",
};
export const LEVEL_NAMES: Readonly<Record<Rating, string>> = {
  0: "Не знаю",
  1: "С помощью",
  2: "Без помощи",
  3: "Сложные задачи",
};

/**
Where an answer came from. The hand of the person is the sharpest mark; a fill for one skill
gives way to it, a fill for a topic gives way to a fill for a skill, and so on down to the whole
sheet. After a reload everything the server holds counts as put by hand.
*/
export type AnswerSource = "sheet" | "group" | "topic" | "hand";

const SHARP: Readonly<Record<AnswerSource, number>> = { sheet: 1, group: 2, topic: 3, hand: 4 };

/**
What one skill answers now: its value, where the value came from, and whether the lead refused
to rate it instead.
*/
export interface Mark {
  readonly value: Rating | null;
  readonly source: AnswerSource;
  readonly cannot?: boolean;
  /**
  What a refusal put by hand has pushed aside: taking the refusal off brings it back.
  */
  readonly before?:
    | { readonly value: Rating | null; readonly note: string; readonly source: AnswerSource }
    | undefined;
}

export type Marks = ReadonlyMap<string, Mark>;

/**
The marks over the rows a fill may still write: sent rows answer forever and carry no mark. A
refusal that still waits for its reason is a mark too: no fill may take it for a blank.
What the screen remembers from this visit wins; what came from the server was put by hand.
*/
export function marksOf(items: readonly Item[], sources: ReadonlyMap<string, Mark>): Marks {
  const rows = items.filter((item) => !item.sent && (isAnswered(item) || item.cannotRate));
  const pairs = rows.map((item): readonly [string, Mark] => {
    const known = sources.get(item.id);
    const mark: Mark = {
      value: item.value,
      source: known?.source ?? "hand",
      ...(item.cannotRate && { cannot: true, before: known?.before }),
    };
    return [item.id, mark];
  });
  return new Map(pairs);
}

/**
One row an action wrote: the mark before it and the mark after. The whole action is undone
together, never a row of it alone.
*/
export interface Write {
  readonly id: string;
  readonly from: Mark | null;
  /**
  Null after the clearing.
  */
  readonly to: Mark | null;
}

export interface BulkDone {
  readonly writes: readonly Write[];
  /**
  Rows the action left alone because a sharper mark stands on them.
  */
  readonly left: number;
}

export function changedAnswers(plan: BulkDone): number {
  return plan.writes.filter((entry) => entry.from !== null).length;
}

interface Plan {
  readonly marks: Marks;
  readonly ids: readonly string[];
  readonly scope: AnswerSource;
  readonly isForce: boolean;
  readonly to: Mark;
  /**
  Whether the row already answers exactly this and the action may pass it by.
  */
  readonly same: (mark: Mark) => boolean;
}

type Step = Write | "same" | "left";

function stepOf(plan: Plan, id: string): Step {
  const previous = plan.marks.get(id);
  if (previous === undefined) return { id, from: null, to: plan.to };
  if (plan.same(previous)) return "same";
  return !plan.isForce && SHARP[previous.source] > SHARP[plan.scope]
    ? "left"
    : { id, from: previous, to: plan.to };
}

function planWrites(plan: Plan): BulkDone {
  const steps = plan.ids.map((id) => stepOf(plan, id));
  return {
    writes: steps.filter((step): step is Write => typeof step !== "string"),
    left: steps.filter((step) => step === "left").length,
  };
}

/**
One mass press: over which head the value goes and whether the finer marks give way to it.
*/
export interface Bulk {
  readonly scope: AnswerSource;
  readonly isForce: boolean;
}

/**
The value for every row of the scope. A row that already shows this value is passed by and
counted as neither; a row with a finer mark is left and named in `left`.
*/
export function planBulk(
  marks: Marks,
  ids: readonly string[],
  fill: Bulk & { readonly value: Rating },
): BulkDone {
  const { scope, isForce, value } = fill;
  return planWrites({
    marks,
    ids,
    scope,
    isForce,
    to: { value, source: scope },
    same: (mark) => mark.value === value && mark.cannot === undefined,
  });
}

/**
The lead's mass refusal: the reason asked once, the refusal put on every row of the scope.
A row already refused at this rank or below only gets the new reason.
*/
export function planCannot(marks: Marks, ids: readonly string[], bulk: Bulk): BulkDone {
  return planWrites({
    ...bulk,
    marks,
    ids,
    to: { value: null, source: bulk.scope, cannot: true },
    same: () => false,
  });
}

function isSameMark(now: Mark | undefined, to: Mark | null): boolean {
  return now === undefined || to === null
    ? now === undefined && to === null
    : now.value === to.value && now.source === to.source && now.cannot === to.cannot;
}

/**
Which writes an undo may take back: exactly the rows nobody has touched since the action.
*/
export function untouchedSince<W extends Write>(
  current: Marks,
  writes: readonly W[],
): readonly W[] {
  return writes.filter(({ id, to }) => isSameMark(current.get(id), to));
}

export interface Filters {
  readonly onlyEmpty: boolean;
  readonly onlyMain: boolean;
}

export interface View extends Filters {
  /**
  Keep edits visible until the topic is complete or the filters move.
  */
  readonly held: ReadonlySet<string>;
  readonly focused: string | null;
}

function isBlankOrHeld(item: Item, view: View): boolean {
  return !item.isOptional && !item.sent && (!isAnswered(item) || view.held.has(item.id));
}

function isShown(item: Item, view: View): boolean {
  return (!view.onlyMain || item.main) && (!view.onlyEmpty || isBlankOrHeld(item, view));
}

export function makeView(filters: Filters): View {
  return { ...filters, held: new Set<string>(), focused: null };
}

export function firstView(): View {
  return makeView({ onlyEmpty: false, onlyMain: false });
}

export function holdRow(view: View, skillId: string): View {
  return view.held.has(skillId) ? view : { ...view, held: new Set([...view.held, skillId]) };
}

// Read the same topics as the canvas, including rows behind folded heads.
export function shownRows(topics: readonly TopicSection[]): readonly Item[] {
  return topics.flatMap((topic) => topic.rows);
}

export interface Topic {
  readonly name: string;
  readonly done: number;
  readonly total: number;
}

export interface TopicSection extends Topic {
  /**
  The rows of the current filters; a folded head keeps its section, only the rows stand hidden.
  */
  readonly rows: readonly Item[];
}

function topicOf(name: string, items: readonly Item[], view: View): TopicSection {
  const { done, total, left } = roleProgress(items);
  const rows =
    left === 0 && view.onlyEmpty
      ? []
      : items.filter((item) => isShown(item, view)).toSorted(compareRows);
  return { name, done, total, rows };
}

// Count the entire section before applying filters. Folding only hides the rendered rows.
export function topicSections(items: readonly Item[], view: View): readonly TopicSection[] {
  return orderedTopics(items).map(([name, rows]) => topicOf(name, rows, view));
}

/**
Canvas sections only: topics that still have a row under the current filters. The strip and the
table of contents use `topicSections`, which keeps every topic and counts only required skills.
*/
export function sectionsOf(items: readonly Item[], view: View): readonly TopicSection[] {
  return topicSections(items, view).filter((section) => section.rows.length > 0);
}

/**
Which heads stand folded: each topic owns a key. Folded all is a press that closed
every head, opened all is an empty set of keys.
*/
export type Closed = ReadonlySet<string>;

export function topicKey(name: string): string {
  return `t${name}`;
}

export function toggleClosed(closed: Closed, key: string): Closed {
  const next = new Set(closed);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function toggleAllClosed(closed: Closed, keys: readonly string[]): Closed {
  return keys.length > 0 && keys.every((key) => closed.has(key))
    ? new Set<string>()
    : new Set(keys);
}

export function topicNote(topic: Topic): string {
  return topic.total === 0 ? "" : `${String(topic.done)} из ${String(topic.total)}`;
}

export function topicId(name: string): string {
  return `topic-${name}`;
}

const PLURAL = new Intl.PluralRules("ru");
const SKILL_WORDS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "навык", few: "навыка" };

export function skillWord(count: number): string {
  return SKILL_WORDS[PLURAL.select(count)] ?? "навыков";
}

const MAIN_SKILL_WORDS: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: "главный навык",
  few: "главных навыка",
};

/**
The words behind the count of the leading filter: the count of the main skills
agrees with its number by the Russian plural rules.
*/
export function mainSkillWord(count: number): string {
  return MAIN_SKILL_WORDS[PLURAL.select(count)] ?? "главных навыков";
}

/**
Which rows giving the answers back clears: exactly the skills the take button filled, and among them
none the person has changed since. A skill answered before the button was never filled, so it is not here.
*/
export function revertIds(filled: readonly string[], edited: ReadonlySet<string>): string[] {
  return filled.filter((id) => !edited.has(id));
}

export function filledLabel(count: number): string {
  return `Заполнено ${String(count)} ${skillWord(count)}`;
}

function placeOf(rows: readonly Item[], skillId: string | undefined): number {
  return rows.findIndex((row) => row.id === skillId);
}

export function rowAfter(rows: readonly Item[], skillId: string | undefined): string | undefined {
  return rows[placeOf(rows, skillId) + 1]?.id;
}

export function rowBefore(rows: readonly Item[], skillId: string | undefined): string | undefined {
  return rows[placeOf(rows, skillId) - 1]?.id;
}

/**
The nearest row without a mark below the given one; when none is left below, from the start.
*/
export function nextEmptyId(
  rows: readonly Item[],
  skillId: string | undefined,
): string | undefined {
  const start = placeOf(rows, skillId) + 1;
  const circle = [...rows.slice(start), ...rows.slice(0, start)];
  return circle.find((row) => !row.isOptional && !row.sent && !isAnswered(row))?.id;
}

// Progress is scoped to the role. Explicit bulk actions can also reach optional rows.
export function roleProgress(items: readonly ProgressItem[]): {
  readonly done: number;
  readonly total: number;
  readonly sent: number;
  readonly left: number;
} {
  const required = items.filter((item) => !item.isOptional);
  return {
    total: required.length,
    done: required.filter((item) => isAnswered(item)).length,
    left: countBlanks(required),
    sent: required.filter((item) => item.sent).length,
  };
}

function countBlanks(items: readonly ProgressItem[]): number {
  return items.filter((item) => !item.sent && !isAnswered(item)).length;
}

/**
The filter limits a topic action, folding does not. Count unsent blanks in each set separately.
*/
export function bulkScopeOf(
  items: readonly Item[],
  section: TopicSection,
): { readonly empty: number; readonly hidden: number } {
  const empty = countBlanks(section.rows);
  const total = countBlanks(items.filter((item) => item.topic === section.name));
  return { empty, hidden: total - empty };
}

/*
The words of the bottom bar.
*/

export function setNote(set: number, left: number, isCannot: boolean): string {
  if (isCannot) {
    return left > 0
      ? `Отказов: ${String(set)}, не тронуто ${String(left)}`
      : `Отказов: ${String(set)}`;
  }
  return left > 0
    ? `Поставлено ${String(set)}, не тронуто ${String(left)}`
    : `Поставлено ${String(set)}`;
}

export function undoneNote(count: number): string {
  return `Отменено: ${String(count)}`;
}

const NBSP = "\u{A0}";

export function askNote(left: number): string {
  return `Без ответа ${String(left)}. Поставить «Не${NBSP}знаю»?`;
}

export interface LeadFootState {
  readonly isSent: boolean;
  readonly ready: readonly string[];
  readonly canSend: boolean;
  readonly canRecall: boolean;
}

/**
What the bottom bar of the lead shows: sending is over when every skill of the role is sent and nothing
answered waits; the skills outside the role may stay blank. A short sending still keeps the recall.
*/
export function leadFootOf(items: readonly Item[], canRecall: boolean): LeadFootState {
  const unsent = items.filter((item) => !item.sent);
  const mainLeft = unsent.filter((item) => !isAnswered(item) && item.main).length;
  const ready = unsent.filter((item) => isAnswered(item)).map((item) => item.id);
  const isSent = isRoleSent(items) && ready.length === 0;
  return { isSent, ready, canSend: mainLeft === 0 && ready.length > 0, canRecall };
}

/**
Whether every skill of the role has gone: the open rows outside the role do not hold the sheet back.
*/
export function isRoleSent(items: readonly Pick<Item, "isOptional" | "sent">[]): boolean {
  const required = items.filter((item) => !item.isOptional);
  return required.length > 0 && required.every((item) => item.sent);
}

function answerOf({ value, note, cannotRate }: Item): string {
  return JSON.stringify([value, note, cannotRate]);
}

/**
The bottom bar of the rating screen. The administrator sends only what they have changed: what the
server holds unsent and what was typed over the received rows.
*/
export function leadBarOf(
  items: readonly Item[],
  { skills, canRecall, administrator }: LeadSheet,
): LeadFootState {
  const foot = leadFootOf(items, canRecall);
  if (administrator === undefined) return foot;
  const received = new Map(skills.map((skill) => [skill.id, answerOf(skill)]));
  const changed = items.filter((item) => received.get(item.id) !== answerOf(item));
  const waiting = new Set([...administrator.unsent, ...changed.map(({ id }) => id)]);
  const ready = foot.ready.filter((id) => waiting.has(id));
  return {
    ...foot,
    isSent: administrator.sentAt !== null && waiting.size === 0,
    ready,
    canSend: foot.canSend && ready.length > 0,
  };
}

/**
The share of the points of the main skills as the role gives it, printed for the screen of the lead.
*/
export function mainShareNote(share: number): string {
  return `Они дают ${String(share)}${NBSP}% баллов роли, остальные можно оценить потом.`;
}

/**
What the canvas reports about the topics while the person scrolls.
*/
export interface TopicSight {
  /**
  The topics crossing the strip under the stuck head.
  */
  readonly onStrip: ReadonlySet<string>;
  /**
  The topics that touch the window anywhere below the head.
  */
  readonly onScreen: ReadonlySet<string>;
  /**
  Whether the page has reached its end and cannot scroll further.
  */
  readonly atBottom: boolean;
}

/**
The first topic touching the strip; at the end of the page the last one still on the screen.
The short last topics never reach the strip, so without the end case they stay unlit.
*/
export function pickActive(names: readonly string[], sight: TopicSight): string {
  if (sight.atBottom) {
    const tail = names.findLast((name) => sight.onScreen.has(name));
    if (tail !== undefined) return tail;
  }
  return names.find((name) => sight.onStrip.has(name)) ?? "";
}

/**
Whether the answer of the employee has been sent: a sending always takes the whole sheet at once,
so one sent row already proves the fact. The sent line must not fall back to the form when the
catalogue grew after the sending and new skills were never rated.
*/
export function isAnswerSent(skills: readonly { readonly sent: boolean }[]): boolean {
  return skills.some((skill) => skill.sent);
}

export const SIGNED_OUT_TEXT =
  "Вход закончился. Войдите под своим именем в другой вкладке, оценки здесь не потеряны";

const BEFORE_FIRST_EDIT = "Оценки сохраняются сами";

const SAVE_TEXT: Readonly<Record<SaveState, string>> = {
  saving: "Сохраняем…",
  saved: "Сохранено",
  failed: "Не сохранилось, проверьте связь",
  signedOut: SIGNED_OUT_TEXT,
  refused: "Часть изменений не принята",
};

/**
What has been typed is not saved while it still waits for the pause in typing.
*/
export function shownSaveState(saveState: SaveState, isWaiting: boolean): SaveState {
  return isWaiting && saveState === "saved" ? "saving" : saveState;
}

export function saveTextOf(saveState: SaveState, isTouched: boolean): string {
  return !isTouched && saveState === "saved" ? BEFORE_FIRST_EDIT : SAVE_TEXT[saveState];
}

export function toChange(skillId: string, patch: Patch, isLead: boolean): RatingChange {
  if (isLead) return { skillId, ...patch };
  const { value, note } = patch;
  return { skillId, ...(value !== undefined && { value }), ...(note !== undefined && { note }) };
}
