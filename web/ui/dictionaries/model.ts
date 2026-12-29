/**
Pure helpers of the reference books: words, checks and the payloads of the server's saveEntry.
*/
import type { DictionaryKind, DictionaryRow } from "../../contract/dictionaries.ts";
import { ofPersonWord, personWord } from "../admin/model.ts";
import { nameProblemOf } from "../name-problem.ts";
import { skillWord } from "../sheet/model.ts";
import { type Ask, RESTORE_NOTE } from "../shell/ask.ts";

const MOST_POINTS = 1000;

/**
The books of each tab. The topics and the scale stand with the skills they belong to.
*/
export const TAB_BOOKS = {
  skills: ["stage", "scale"],
  products: ["product"],
  jobs: ["job"],
  grades: ["grade", "level"],
} as const satisfies Readonly<Record<string, readonly DictionaryKind[]>>;

export const BOOK_TITLES: Readonly<Record<DictionaryKind, string>> = {
  product: "Продукты",
  job: "Должности",
  grade: "Грейды HR",
  level: "Уровни по навыкам",
  stage: "Темы навыков",
  scale: "Шкала оценок",
};

/**
One edited line: every field as a string, empty meaning nothing chosen.
*/
export interface Draft {
  readonly name: string;
  readonly gradeId: string;
  readonly expectedLevelId: string;
  readonly from: string;
  readonly about: string;
}

export const EMPTY_DRAFT: Draft = {
  name: "",
  gradeId: "",
  expectedLevelId: "",
  from: "",
  about: "",
};

export function draftOf(row: DictionaryRow | undefined): Draft {
  if (row === undefined) return EMPTY_DRAFT;
  return {
    name: row.name,
    gradeId: row.gradeId ?? "",
    expectedLevelId: row.expectedLevelId ?? "",
    from: row.from === null ? "" : String(row.from),
    about: row.about,
  };
}

/**
A new grade expects a level: the first one offered stands ready in the field.
*/
export function startingDraft(kind: DictionaryKind, references: readonly DictionaryRow[]): Draft {
  return kind === "grade"
    ? { ...EMPTY_DRAFT, expectedLevelId: references[0]?.id ?? "" }
    : EMPTY_DRAFT;
}

function usesNote(kind: DictionaryKind, count: number): string {
  if (["product", "job", "grade"].includes(kind))
    return `у ${String(count)} ${ofPersonWord(count)}`;
  return kind === "level"
    ? `${String(count)} ${personWord(count)} на уровне`
    : `${String(count)} ${skillWord(count)}`;
}

function nameOf(references: readonly DictionaryRow[], id: string | null): string {
  return id === null ? "—" : (references.find((row) => row.id === id)?.name ?? "—");
}

function extraOf(
  kind: DictionaryKind,
  row: DictionaryRow,
  references: readonly DictionaryRow[],
): string {
  if (kind === "job")
    return row.gradeId === null ? "" : `обычный грейд ${nameOf(references, row.gradeId)}`;
  if (kind === "grade") return `ожидаемый уровень: ${nameOf(references, row.expectedLevelId)}`;
  return kind === "level" ? `баллы от ${String(row.from ?? 0)}` : row.about;
}

/**
The grey line under the name: how far the value is used and what else it holds.
The scale keeps its use count to itself: the server says nothing about it.
*/
export function rowNote(
  kind: DictionaryKind,
  row: DictionaryRow,
  references: readonly DictionaryRow[],
): string {
  const parts: string[] = [];
  if (kind !== "scale" && row.uses > 0) parts.push(usesNote(kind, row.uses));
  const extra = extraOf(kind, row, references);
  if (extra !== "") parts.push(extra);
  return parts.join(" · ");
}

const BOOK_NAME_WORDS = {
  emptyName: "Введите название",
  alreadyTaken: "Такое название уже есть",
} as const;

/**
The name check of any book, the two refusal phrases of the server.
*/
export const nameProblem = (name: string, taken: readonly string[]): string =>
  nameProblemOf({ name, taken, ...BOOK_NAME_WORDS });

/**
The threshold check of a level: a whole number of points up to 1000, one value per level.
The units are those of the calculation: points out of 1000, as the score by a role.
*/
export function pointsProblem(
  text: string,
  rows: readonly DictionaryRow[],
  id: string | undefined,
): string {
  const value = text.trim();
  if (!/^\d+$/u.test(value)) return "Введите число";
  const points = Number(value);
  if (points > MOST_POINTS) return `Порог — число от 0 до ${String(MOST_POINTS)}`;
  return rows.some((row) => row.id !== id && row.from === points) ? "Такой порог уже занят" : "";
}

/**
What the screen checks before it asks the server to save a line: the name first, for a level also
its threshold. The check is the same when a line is added and when one is edited, so a pressed
save button never stays silent.
*/
export interface SaveCheck {
  readonly kind: DictionaryKind;
  readonly draft: Draft;
  readonly rows: readonly DictionaryRow[];
  readonly editing: DictionaryRow | undefined;
}

export function saveProblem({ kind, draft, rows, editing }: SaveCheck): string {
  const taken = rows.filter((row) => row.id !== editing?.id).map(({ name }) => name);
  const name = nameProblem(draft.name, taken);
  return name === "" && kind === "level" ? pointsProblem(draft.from, rows, editing?.id) : name;
}

export type SideKind = "points" | "about" | "pick" | "none";

/**
What a line of the book holds next to its name; a step of the scale holds the name only.
*/
export function sideFieldOf(kind: DictionaryKind): SideKind {
  if (kind === "level") return "points";
  if (kind === "stage") return "about";
  return kind === "scale" || kind === "product" ? "none" : "pick";
}

/**
Whether the edited line is the bottom level. The saved threshold decides, not the typed one:
an emptied field reads as 0 and must not lock itself.
*/
export function isBottomLevel(
  kind: DictionaryKind,
  rows: readonly DictionaryRow[],
  id: string,
): boolean {
  return kind === "level" && rows.some((row) => row.id === id && row.from === 0);
}

/**
The bottom level starts at 0 and stays; the scale only renames its steps.
*/
export function canDelete(kind: DictionaryKind, row: DictionaryRow): boolean {
  return kind !== "scale" && !(kind === "level" && row.from === 0);
}

/**
Only the books whose lines have an order of their own can move them: levels stand in the order of
their thresholds and the steps of the scale in the order of their marks, so arrows there would
promise what the order of the numbers forbids.
*/
export function canMove(kind: DictionaryKind): boolean {
  return kind !== "level" && kind !== "scale";
}

/**
The other values a used one trades its holders for.
*/
export function replacementOptions(
  rows: readonly DictionaryRow[],
  id: string,
): readonly DictionaryRow[] {
  return rows.filter((row) => row.id !== id);
}

/**
The ask on the spot about deleting an unused value.
*/
export function deleteAsk(row: DictionaryRow): Ask {
  return { question: `Удалить «${row.name}»?`, note: RESTORE_NOTE };
}

/**
The ask about a used value: it trades its holders before leaving. A value that only job titles,
grades or skills hold is not told as people who do not exist; the ask just says that it is used.
*/
export function replaceNote(kind: DictionaryKind, row: DictionaryRow): string {
  const held = row.uses === 0 ? "используется" : usesNote(kind, row.uses);
  return `«${row.name}» ${held}. Заменить на:`;
}

/**
What saveEntry takes: the fields a book carries, each optional beyond its name.
*/
export interface EntryPayload {
  readonly kind: DictionaryKind;
  readonly id?: string;
  readonly name: string;
  readonly gradeId?: string | null;
  readonly expectedLevelId?: string | null;
  readonly fromPoints?: number;
  readonly about?: string;
}

type Builder = (name: string, draft: Draft) => Omit<EntryPayload, "id">;

const BUILDERS: Readonly<Record<DictionaryKind, Builder>> = {
  product: (name) => ({ kind: "product", name }),
  job: (name, draft) => ({
    kind: "job",
    name,
    gradeId: draft.gradeId === "" ? null : draft.gradeId,
  }),
  grade: (name, draft) => ({
    kind: "grade",
    name,
    expectedLevelId: draft.expectedLevelId === "" ? null : draft.expectedLevelId,
  }),
  level: (name, draft) => ({ kind: "level", name, fromPoints: Number(draft.from) }),
  stage: (name, draft) => ({ kind: "stage", name, about: draft.about }),
  scale: (name) => ({ kind: "scale", name }),
};

/**
The payload of saveEntry: only the fields this book holds, the name trimmed.
The threshold travels with a level even as its zero, which the server accepts.
*/
export function entryInput(
  kind: DictionaryKind,
  id: string | undefined,
  draft: Draft,
): EntryPayload {
  const payload = BUILDERS[kind](draft.name.trim(), draft);
  return id === undefined ? payload : { ...payload, id };
}
