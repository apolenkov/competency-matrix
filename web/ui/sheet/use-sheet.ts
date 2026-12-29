"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Rating, SheetActions, TopicAbout } from "../../contract/sheet.ts";
import {
  type Filters,
  firstView,
  holdRow,
  isAnswered,
  type Item,
  makeView,
  nextEmptyId,
  sectionsOf,
  shownRows,
  topicSections,
  type View,
} from "./model.ts";
import { useActiveTopic } from "./use-active-topic.ts";
import { type Editor, useDrafts } from "./use-drafts.ts";
import { type Folds, type FoldView, useFolds } from "./use-folds.ts";
import { revealRow, useKeys } from "./use-keys.ts";
import { type MassView, useMarkStore, useMass } from "./use-mass.ts";
import { type Tips, useTips } from "./use-tips.ts";

/**
Where a popover stands open: on a value button, over a topic or a skill, or the panel of topics.
*/
export type SheetPop =
  | { readonly kind: "topic"; readonly name: string; readonly anchor: HTMLElement }
  | {
      readonly kind: "skill";
      readonly top: number;
      readonly id: string;
      readonly anchor: HTMLElement;
    }
  | { readonly kind: "panel"; readonly anchor: HTMLElement }
  /**
  One mark for a whole topic or sheet. The keys come here with a value already chosen.
  */
  | {
      readonly kind: "mass";
      readonly scope: "sheet" | "topic";
      readonly name: string | null;
      readonly value: Rating | null;
      readonly anchor: HTMLElement;
    }
  /**
  The lead's mass refusal: the reason is asked once here and then stands on every row of the head.
  */
  | {
      readonly kind: "cannot";
      readonly scope: "sheet" | "group" | "topic";
      readonly name: string | null;
      readonly anchor: HTMLElement;
    }
  | null;

export interface SheetState extends FoldView, MassView {
  readonly isLead: boolean;
  /**
  What each topic means.
  */
  readonly topicAbout: readonly TopicAbout[];
  readonly items: readonly Item[];
  /**
  The canvas rows that pass the filters, in the flat order of the screen.
  */
  readonly rows: readonly Item[];
  /**
  The topics of the canvas and the panel, with the rows the filters show under them;
  a folded head keeps its place, only its rows hide.
  */
  readonly topics: ReturnType<typeof sectionsOf>;
  /**
  The topic under the top strip of the window.
  */
  readonly active: string;
  readonly currentId: string | undefined;
  readonly isTouched: boolean;
  /**
  Something typed has not reached the queue yet: the bar must not call the sheet saved.
  */
  readonly isWaiting: boolean;
  readonly view: View;
  readonly tips: Tips;
  readonly pop: SheetPop;
  readonly openPop: (pop: NonNullable<SheetPop>) => void;
  readonly closePop: () => void;
  readonly focusRow: (skillId: string) => void;
  readonly toggleFilter: (filter: keyof Filters) => void;
  readonly jumpToEmpty: () => void;
  /**
  Rows and buttons that Escape and Tab must not reach while the panel of topics is closed.
  */
  readonly isFocusable: (skillId: string) => boolean;
}

interface SheetSource {
  readonly isLead: boolean;
  readonly topicAbout: SheetState["topicAbout"];
  readonly skills: readonly Item[];
  readonly actions: SheetActions;
  /**
  The name under which the folded heads of this sheet are remembered in the browser.
  */
  readonly storageKey: string;
  /**
  Names every row the person changes, so the screen can remember which rows are still theirs alone.
  */
  readonly onEdit?: (skillId: string) => void;
}

/*
What the person types: the drafts of the rows, and the memory of which rows they touched.
*/

/**
Whatever the person touches makes the row stay under a running filter and the bar learn that
the sheet has changed since the load.
*/
function trackEditor(editor: Editor, note: (item: Item) => void): Editor {
  const mark =
    <A extends readonly unknown[], R>(edit: (item: Item, ...rest: A) => R) =>
    (item: Item, ...rest: A): R => {
      note(item);
      return edit(item, ...rest);
    };
  return {
    rate: mark(editor.rate),
    clear: mark(editor.clear),
    toggleCannot: mark(editor.toggleCannot),
    markCannot: mark(editor.markCannot),
    restore: mark(editor.restore),
    write: mark(editor.write),
    flush: editor.flush,
    flushAll: editor.flushAll,
    forget: editor.forget,
  };
}

type TrackedView = Pick<SheetState, "items" | "isTouched" | "isWaiting">;

interface Tracked {
  readonly items: readonly Item[];
  readonly editor: Editor;
  readonly isTouched: boolean;
  readonly view: TrackedView;
}

function useTrackedDrafts(
  source: SheetSource,
  setView: (function_: (old: View) => View) => void,
): Tracked {
  const { isLead, skills, actions, onEdit } = source;
  const drafts = useDrafts({ base: skills, isLead, actions });
  const [isTouched, setTouched] = useState(false);
  const note = useCallback(
    (item: Item): void => {
      setTouched(true);
      onEdit?.(item.id);
      setView((old) => holdRow(old, item.id));
    },
    [onEdit, setView],
  );
  const editor = useMemo(() => trackEditor(drafts.editor, note), [drafts.editor, note]);
  return {
    items: drafts.items,
    editor,
    isTouched,
    view: { items: drafts.items, isTouched, isWaiting: drafts.isWaiting },
  };
}

/*
The canvas: what the filters show, in the accepted order.
*/

interface CanvasSource {
  readonly items: readonly Item[];
  readonly view: View;
  readonly folds: Folds;
}

function useCanvas({ items, view, folds }: CanvasSource): {
  readonly rows: readonly Item[];
  readonly shown: readonly Item[];
  readonly topics: ReturnType<typeof sectionsOf>;
  readonly topicOf: ReadonlyMap<string, string>;
  readonly view: Pick<SheetState, "rows" | "topics" | "active">;
} {
  const topics = useMemo(() => sectionsOf(items, view), [items, view]);
  const shown = useMemo(() => shownRows(topics), [topics]);
  const { open } = folds;
  const rows = useMemo(() => shown.filter((item) => open.has(item.id)), [shown, open]);
  // Rows and fold controls can change identity while the visible topic order stays the same.
  const joined = topics.map((topic) => topic.name).join("\n");
  const names = useMemo(() => (joined === "" ? [] : joined.split("\n")), [joined]);
  const active = useActiveTopic(names);
  const topicOf = useMemo(() => new Map(items.map((item) => [item.id, item.topic])), [items]);
  return { rows, shown, topics, topicOf, view: { rows, topics, active } };
}

/*
Where the person is on the canvas: the current row, the jumps, the filters.
*/

function currentOf(rows: readonly Item[], focused: string | null): string | undefined {
  const held = rows.find((row) => row.id === focused);
  return (held ?? rows.find((row) => !row.isOptional && !row.sent && !isAnswered(row)))?.id;
}

// Without a visible selection currentOf already points at the first open blank.
function jumpTarget(
  rows: readonly Item[],
  current: string | undefined,
  focused: string | null,
): string | undefined {
  return current === undefined || current === focused ? nextEmptyId(rows, current) : current;
}

interface NavSource {
  readonly canvas: ReturnType<typeof useCanvas>;
  readonly folds: Folds;
  readonly view: View;
  readonly setView: (update: (old: View) => View) => void;
}

function useRevealRow(): (skillId?: string) => void {
  const pending = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      if (pending.current !== undefined) cancelAnimationFrame(pending.current);
    },
    [],
  );
  return (skillId) => {
    // A later focus change cancels a jump that was waiting for a topic to unfold.
    if (pending.current !== undefined) cancelAnimationFrame(pending.current);
    if (skillId === undefined) {
      pending.current = undefined;
      return;
    }
    pending.current = requestAnimationFrame(() => {
      pending.current = undefined;
      revealRow(skillId);
    });
  };
}

function useRowNav({
  canvas,
  folds,
  view,
  setView,
}: NavSource): Pick<
  SheetState,
  "currentId" | "focusRow" | "jumpToEmpty" | "isFocusable" | "toggleFilter"
> {
  const currentId = currentOf(canvas.rows, view.focused);
  const reveal = useRevealRow();
  const focusRow = (skillId: string): void => {
    reveal();
    setView((old) => (old.focused === skillId ? old : { ...old, focused: skillId }));
  };
  const jumpToEmpty = (): void => {
    const id = jumpTarget(canvas.shown, currentId, view.focused);
    if (id === undefined) return;
    focusRow(id);
    const topic = canvas.topicOf.get(id);
    if (topic !== undefined) folds.view.openTopic(topic);
    reveal(id);
  };
  const isFocusable = (skillId: string): boolean => folds.open.has(skillId);
  const toggleFilter = (filter: keyof Filters): void => {
    setView((old) => makeView({ ...old, [filter]: !old[filter] }));
  };
  return { currentId, focusRow, jumpToEmpty, isFocusable, toggleFilter };
}

/**
Opening a skill sets the initial row even on browsers that do not focus a tapped button.
*/
function usePop(
  setView: (update: (old: View) => View) => void,
): Pick<SheetState, "pop" | "openPop" | "closePop"> {
  const [pop, setPop] = useState<SheetPop>(null);
  return {
    pop,
    openPop: (next) => {
      setPop(next);
      if (next.kind === "skill") setView((old) => ({ ...old, focused: next.id }));
    },
    closePop: () => {
      setPop(null);
    },
  };
}

/**
The screen over one long canvas: the filters, the folds the browser remembers, the marks of this
visit, the stack of whole mass actions, and the keys over all of it.
*/
export function useSheet(source: SheetSource): SheetState {
  const [view, setView] = useState<View>(firstView);
  const tracked = useTrackedDrafts(source, setView);
  const allTopics = useMemo(() => topicSections(tracked.items, firstView()), [tracked.items]);
  const folds = useFolds(source.storageKey, allTopics);
  const store = useMarkStore(tracked.items);
  const canvas = useCanvas({ items: tracked.items, view, folds });
  /*
  A mass press reaches every row the filters show, the folded heads included.
  */
  const mass = useMass({ ...store, ...tracked, rows: canvas.shown });
  const nav = useRowNav({ canvas, folds, view, setView });
  const popped = usePop(setView);
  useSheetKeys({ canvas, folds, mass, nav, popped });
  return {
    isLead: source.isLead,
    topicAbout: source.topicAbout,
    view,
    tips: useTips(),
    ...popped,
    ...tracked.view,
    ...canvas.view,
    ...folds.view,
    ...mass,
    ...nav,
  };
}

function useSheetKeys({
  canvas,
  folds,
  mass,
  nav,
  popped: { pop, openPop },
}: {
  readonly canvas: ReturnType<typeof useCanvas>;
  readonly folds: Folds;
  readonly mass: MassView;
  readonly nav: ReturnType<typeof useRowNav>;
  readonly popped: ReturnType<typeof usePop>;
}): void {
  useKeys({
    isCovered: mass.pending !== null || (pop !== null && pop.kind !== "skill"),
    rows: canvas.rows,
    currentId: nav.currentId,
    visible: folds.open,
    rate: mass.rate,
    focusRow: nav.focusRow,
    bulkTopic: (topic, value) => {
      const anchor = document.activeElement;
      if (mass.replacedBy("topic", topic, value) > 0 && anchor instanceof HTMLElement)
        openPop({ kind: "mass", scope: "topic", name: topic, value, anchor });
      else mass.bulk("topic", topic, value);
    },
    undo: mass.undo,
  });
}
