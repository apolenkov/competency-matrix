"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import {
  type Closed,
  toggleAllClosed,
  toggleClosed,
  topicKey,
  type topicSections,
} from "./model.ts";

/*
The folded heads: the browser is their store, so a reload or a second tab keeps them.
*/

const CLOSED_EVENT = "cm-sheet-closed";

function foldKey(storageKey: string): string {
  return `cm-sheet-closed:${storageKey}`;
}

function subscribeFolds(onChange: () => void): () => void {
  globalThis.addEventListener(CLOSED_EVENT, onChange);
  globalThis.addEventListener("storage", onChange);
  return () => {
    globalThis.removeEventListener(CLOSED_EVENT, onChange);
    globalThis.removeEventListener("storage", onChange);
  };
}

function readFolds(storageKey: string): string {
  return globalThis.localStorage.getItem(foldKey(storageKey)) ?? "";
}

function writeFolds(storageKey: string, closed: Closed): void {
  try {
    globalThis.localStorage.setItem(foldKey(storageKey), JSON.stringify([...closed]));
    globalThis.dispatchEvent(new Event(CLOSED_EVENT));
  } catch {
    // A private window may forget the folds: the sheet keeps working without the memory.
  }
}

function parseFolds(raw: string): Closed {
  try {
    const saved: unknown = JSON.parse(raw);
    return new Set(Array.isArray(saved) ? (saved as string[]) : []);
  } catch {
    return new Set<string>();
  }
}

/**
The ids of the rows that no folded head hides: keys never rate what the person cannot see.
*/
function openRows(topics: ReturnType<typeof topicSections>, closed: Closed): ReadonlySet<string> {
  const rows = topics
    .filter((topic) => !closed.has(topicKey(topic.name)))
    .flatMap((topic) => topic.rows);
  return new Set(rows.map((row) => row.id));
}

export interface FoldView {
  readonly isClosed: (key: string) => boolean;
  readonly hasClosedHeads: boolean;
  readonly toggleKey: (key: string) => void;
  readonly toggleAll: () => void;
  /**
  Opens one topic without closing anything else: a jump from the panel or the strip.
  */
  readonly openTopic: (topic: string) => void;
}

export interface Folds {
  readonly view: FoldView;
  readonly open: ReadonlySet<string>;
}

export function useFolds(storageKey: string, topics: ReturnType<typeof topicSections>): Folds {
  const read = useCallback(() => readFolds(storageKey), [storageKey]);
  const empty = useCallback(() => "", []);
  const raw = useSyncExternalStore(subscribeFolds, read, empty);
  const closed = useMemo(() => (raw === "" ? new Set<string>() : parseFolds(raw)), [raw]);
  const keep = useCallback(
    (next: Closed): void => {
      writeFolds(storageKey, next);
    },
    [storageKey],
  );
  return {
    open: useMemo(() => openRows(topics, closed), [topics, closed]),
    view: foldsView(topics, closed, keep),
  };
}

function foldKeys(topics: ReturnType<typeof topicSections>): string[] {
  return topics.map((topic) => topicKey(topic.name));
}

function foldsView(
  topics: ReturnType<typeof topicSections>,
  closed: Closed,
  keep: (next: Closed) => void,
): FoldView {
  const keys = foldKeys(topics);
  return {
    isClosed: (key: string) => closed.has(key),
    hasClosedHeads: keys.some((key) => closed.has(key)),
    toggleKey: (key: string) => {
      keep(toggleClosed(closed, key));
    },
    toggleAll: () => {
      keep(keys.some((key) => closed.has(key)) ? new Set<string>() : toggleAllClosed(closed, keys));
    },
    openTopic: (topic: string) => {
      const opened = new Set([topicKey(topic)]);
      keep(closed.difference(opened));
    },
  };
}
