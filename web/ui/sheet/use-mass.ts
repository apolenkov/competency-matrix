import { useMemo, useState } from "react";

import type { Rating } from "../../contract/sheet.ts";
import {
  type AnswerSource,
  type BulkDone,
  changedAnswers,
  type Item,
  type Mark,
  marksOf,
  planBulk,
  planCannot,
  untouchedSince,
  type Write,
} from "./model.ts";
import { idsIn } from "./topic-groups.ts";
import type { Editor } from "./use-drafts.ts";

/**
The result of one confirmed action or undo.
*/
export type SheetWord =
  | { readonly kind: "set"; readonly set: number; readonly cannot: boolean }
  | { readonly kind: "undo" | "clear"; readonly count: number };

/**
One press of a mass button: over which head, with what value, and the reason for a refusal.
*/
interface MassAction {
  readonly scope: AnswerSource;
  readonly name: string | null;
  readonly value: Rating | null;
  readonly cannot: boolean;
  readonly reason: string;
}

interface Saved {
  readonly value: Rating | null;
  readonly note: string;
  readonly cannotRate: boolean;
}

/**
One row a mass action wrote: the mark it left there and all that stood before it.
*/
interface UndoRow extends Write {
  readonly prev: Saved;
  /**
  The note the action left: words written since then are the person's own and outlive the undo.
  */
  readonly note: string;
}

/**
What the screen may do with the marks of the sheet and what the bar tells about it.
*/
export interface MassView {
  readonly editor: Editor;
  readonly word: SheetWord | null;
  readonly canUndo: boolean;
  readonly rate: (item: Item, value: Rating) => void;
  readonly bulk: (scope: AnswerSource, name: string | null, value: Rating) => void;
  /**
  How many answers already given such a press would replace: the dialog warns of them first.
  */
  readonly replacedBy: (scope: AnswerSource, name: string | null, value: Rating) => number;
  readonly bulkCannot: (scope: AnswerSource, name: string | null, reason: string) => void;
  /**
  How many skills of the head the lead could still refuse: the unsent ones.
  */
  readonly countIn: (scope: AnswerSource, name: string | null) => number;
  readonly pending: Pending | null;
  readonly cancelBulk: () => void;
  readonly confirmBulk: () => void;
  /**
  Empties every unsent row the filters show; one undo brings all of them back.
  */
  readonly clearAll: () => void;
  readonly undo: () => void;
}

/*
The marks of this visit and the stack of whole mass actions over them.
*/

interface MarkStore {
  readonly marks: ReturnType<typeof marksOf>;
  readonly byId: ReadonlyMap<string, Item>;
  readonly stack: readonly UndoRow[][];
  readonly setStack: (function_: (old: readonly UndoRow[][]) => readonly UndoRow[][]) => void;
  readonly setSources: (
    function_: (old: ReadonlyMap<string, Mark>) => ReadonlyMap<string, Mark>,
  ) => void;
}

export function useMarkStore(items: readonly Item[]): MarkStore {
  const [sources, setSources] = useState<ReadonlyMap<string, Mark>>(() => new Map());
  const [stack, setStack] = useState<readonly UndoRow[][]>([]);
  const marks = useMemo(() => marksOf(items, sources), [items, sources]);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  return { marks, byId, stack, setStack, setSources };
}

function savedOf(item: Item): Saved {
  return { value: item.value, note: item.note, cannotRate: item.cannotRate };
}

interface MassDependencies extends MarkStore {
  readonly items: readonly Item[];
  /**
  The rows a press can reach: every row the filters show, folded heads included — a press on a
  head answers the whole head, not only the part that stands open. Keys never use this list.
  */
  readonly rows: readonly Item[];
  readonly editor: Editor;
  readonly setWord: (word: SheetWord | null) => void;
}

function writeItem(editor: Editor, item: Item, action: MassAction): void {
  if (action.cannot) {
    editor.markCannot(item, action.reason);
    return;
  }
  if (action.value !== null) editor.rate(item, action.value);
}

interface Pending {
  readonly action: MassAction;
  readonly plan: BulkDone;
  readonly changed: number;
  readonly total: number;
  readonly signature: string;
}

function applyPlan(dependencies: MassDependencies, action: MassAction, plan: BulkDone): void {
  const rows = plan.writes.flatMap((entry) => {
    const item = dependencies.byId.get(entry.id);
    return item === undefined ? [] : { entry, item };
  });
  if (rows.length === 0) return;
  dependencies.setWord({ kind: "set", set: rows.length, cannot: action.cannot });
  for (const row of rows) writeItem(dependencies.editor, row.item, action);
  dependencies.setStack((old) => [
    ...old,
    rows.map(({ entry, item }) => undoRowOf(entry, item, action)),
  ]);
  dependencies.setSources((old) =>
    putMarks(
      old,
      rows.map(({ entry }) => entry),
    ),
  );
}

function undoRowOf(entry: Write, item: Item, action: MassAction): UndoRow {
  return { ...entry, prev: savedOf(item), note: action.cannot ? action.reason : noteOf(item) };
}

function putMarks(
  old: ReadonlyMap<string, Mark>,
  writes: readonly Write[],
): ReadonlyMap<string, Mark> {
  const next = new Map(old);
  for (const { id, to } of writes) {
    if (to === null) next.delete(id);
    else next.set(id, to);
  }
  return next;
}

function takeMarks(
  old: ReadonlyMap<string, Mark>,
  rows: readonly UndoRow[],
): ReadonlyMap<string, Mark> {
  const next = new Map(old);
  for (const row of rows) {
    if (row.from === null) next.delete(row.id);
    else next.set(row.id, row.from);
  }
  return next;
}

function preview({ marks, rows }: MassDependencies, action: MassAction): Pending {
  const { scope, name, value } = action;
  const ids = idsIn(rows, scope, name);
  const plan =
    value === null
      ? planCannot(marks, ids, { scope, isForce: true })
      : planBulk(marks, ids, { scope, value, isForce: true });
  const changed = changedAnswers(plan);
  return {
    action,
    plan,
    changed,
    total: ids.length,
    signature: JSON.stringify([ids, plan.writes]),
  };
}

function ratingOf(scope: AnswerSource, name: string | null, value: Rating): MassAction {
  return { scope, name, value, cannot: false, reason: "" };
}

function startOf(dependencies: MassDependencies, setPending: (next: Pending | null) => void) {
  return (action: MassAction): void => {
    const next = preview(dependencies, action);
    if (next.changed > 0) {
      setPending(next);
      return;
    }
    setPending(null);
    applyPlan(dependencies, action, next.plan);
  };
}

function useFills(
  dependencies: MassDependencies,
): Pick<MassView, "bulk" | "replacedBy" | "bulkCannot" | "pending" | "confirmBulk" | "cancelBulk"> {
  const [pending, setPending] = useState<Pending | null>(null);
  // A filter or edit invalidates the exact plan the person was asked about.
  if (pending !== null && pending.signature !== preview(dependencies, pending.action).signature)
    setPending(null);
  const start = startOf(dependencies, setPending);
  return {
    pending,
    cancelBulk: () => {
      setPending(null);
    },
    confirmBulk: () => {
      if (pending === null) return;
      setPending(null);
      applyPlan(dependencies, pending.action, pending.plan);
    },
    bulk: (scope, name, value) => {
      const action = ratingOf(scope, name, value);
      applyPlan(dependencies, action, preview(dependencies, action).plan);
    },
    replacedBy: (scope, name, value) => preview(dependencies, ratingOf(scope, name, value)).changed,
    bulkCannot: (scope, name, reason) => {
      start({ scope, name, value: null, cannot: true, reason });
    },
  };
}

/**
An example from work outlives the mark; the reason of a refusal goes with the refusal.
*/
function noteOf(item: Item): string {
  return item.cannotRate ? "" : item.note;
}

/**
The clearing is one action of the stack like any other, so the same undo answers it.
*/
function clearRows({ rows, marks, editor, setStack, setSources, setWord }: MassDependencies): void {
  const full = rows.filter((item) => marks.has(item.id));
  if (full.length === 0) return;
  for (const item of full) {
    editor.restore(item, { value: null, note: noteOf(item), cannotRate: false });
  }
  const undone = full.map((item) => ({
    id: item.id,
    to: null,
    from: marks.get(item.id) ?? null,
    prev: savedOf(item),
    note: noteOf(item),
  }));
  setStack((old) => [...old, undone]);
  setSources((old) => putMarks(old, undone));
  setWord({ kind: "clear", count: full.length });
}

/**
What goes back on a row: its value, and the note only while it is still the one the action left.
A refusal returns with its own reason, for without it the refusal is no answer.
*/
function backOf(row: UndoRow, item: Item): Saved {
  const isOwnNote = !row.prev.cannotRate && item.note !== row.note;
  return isOwnNote ? { ...row.prev, note: item.note } : row.prev;
}

/**
Takes back the last mass action whole. What the person has put by hand since then stands: such a
row no longer carries the mark of the action.
*/
function undoLast(dependencies: MassDependencies): void {
  const { stack, marks, byId, editor, setStack, setSources, setWord } = dependencies;
  const last = stack.at(-1);
  if (last === undefined) return;
  setStack((old) => old.slice(0, -1));
  const rows = untouchedSince(marks, last).flatMap((row) => {
    const item = byId.get(row.id);
    return item === undefined || item.sent ? [] : { row, item };
  });
  for (const { row, item } of rows) editor.restore(item, backOf(row, item));
  setSources((old) =>
    takeMarks(
      old,
      rows.map(({ row }) => row),
    ),
  );
  setWord({ kind: "undo", count: rows.length });
}

type HandEdits = Pick<MassView, "rate" | "editor">;

function refusalOf(before: Mark["before"]): Mark {
  return { value: null, source: "hand", cannot: true, before };
}

type Put = (id: string, to: Mark | null) => void;

/**
The refusal of one skill: put by mistake and taken off again it loses neither the mark nor the words.
*/
function refusalEdits(
  { editor, marks }: MassDependencies,
  put: Put,
): Pick<Editor, "toggleCannot" | "write"> {
  const takeOff = (item: Item): void => {
    const blank = { value: null, note: "", source: "hand" } as const;
    const { value, note, source } = marks.get(item.id)?.before ?? blank;
    editor.restore(item, { value, note, cannotRate: false });
    put(item.id, value === null ? null : { value, source });
  };
  const putOn = (item: Item): void => {
    editor.toggleCannot(item);
    const source = marks.get(item.id)?.source ?? "hand";
    put(item.id, refusalOf({ value: item.value, note: item.note, source }));
  };
  return {
    toggleCannot: (item) => {
      if (item.cannotRate) takeOff(item);
      else putOn(item);
    },
    write: (item, note) => {
      editor.write(item, note);
      if (item.cannotRate) put(item.id, refusalOf(marks.get(item.id)?.before));
    },
  };
}

/**
What the person puts on one skill by hand. It is the sharpest mark, so no mass press takes it away
unasked, and it stays out of the stack: the undo answers for the mass presses alone.
*/
function handOf(dependencies: MassDependencies): HandEdits {
  const { editor, marks, setSources } = dependencies;
  const put: Put = (id, to) => {
    setSources((old) => putMarks(old, [{ id, from: null, to }]));
  };
  return {
    rate: (item, value) => {
      if (item.sent) return;
      const mark = marks.get(item.id);
      if (mark?.value === value && mark.source === "hand") return;
      editor.rate(item, value);
      put(item.id, { value, source: "hand" });
    },
    editor: { ...editor, ...refusalEdits(dependencies, put) },
  };
}

export function useMass(
  source: Pick<MassDependencies, "items" | "rows" | "editor"> & MarkStore,
): MassView {
  const [word, setWord] = useState<SheetWord | null>(null);
  const dependencies: MassDependencies = { ...source, setWord };
  return {
    word,
    canUndo: source.stack.length > 0,
    undo: () => {
      undoLast(dependencies);
    },
    clearAll: () => {
      clearRows(dependencies);
    },
    countIn: (scope, name) => idsIn(source.rows, scope, name).length,
    ...useFills(dependencies),
    ...handOf(dependencies),
  };
}
