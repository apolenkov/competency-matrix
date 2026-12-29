import {
  createContext,
  type Dispatch,
  type SetStateAction,
  useContext,
  useEffect,
  useState,
} from "react";

import type { Rating, SheetActions } from "../../contract/sheet.ts";
import { type Drafts, type Item, type Patch, pruneDrafts, toChange } from "./model.ts";

const NOTE_DELAY_MS = 600;

interface Pending {
  readonly timer: ReturnType<typeof setTimeout>;
  readonly send: () => void;
}

export interface Editor {
  readonly rate: (item: Item, value: Rating) => void;
  /**
  Empties an answered skill again, a normal change with the value gone.
  */
  readonly clear: (item: Item) => void;
  readonly toggleCannot: (item: Item) => void;
  /**
  The mass refusal: the skill goes without a value and the reason asked once stands as its note.
  */
  readonly markCannot: (item: Item, reason: string) => void;
  /**
  The undo of a mass action: the row gets back every field the action wrote over.
  */
  readonly restore: (
    item: Item,
    patch: { readonly value: Rating | null; readonly note: string; readonly cannotRate: boolean },
  ) => void;
  readonly write: (item: Item, note: string) => void;
  readonly flush: (skillId: string) => void;
  readonly flushAll: () => void;
  /**
  Drops what was typed over these skills, so that the answers written by the server show.
  */
  readonly forget: (skillIds: readonly string[]) => void;
}

interface PendingNotes {
  readonly drop: (skillId: string) => void;
  readonly wait: (skillId: string, send: () => void) => void;
  readonly flush: (skillId: string) => void;
  readonly flushAll: () => void;
  /**
  A typed note still waits for the pause before it reaches the queue.
  */
  readonly hasPending: () => boolean;
}

export function createPendingNotes(onWaiting: (isWaiting: boolean) => void): PendingNotes {
  const pending = new Map<string, Pending>();
  const drop = (skillId: string): void => {
    clearTimeout(pending.get(skillId)?.timer);
    pending.delete(skillId);
    onWaiting(pending.size > 0);
  };
  return {
    drop,
    wait: (skillId, send) => {
      drop(skillId);
      const run = (): void => {
        drop(skillId);
        send();
      };
      pending.set(skillId, { timer: setTimeout(run, NOTE_DELAY_MS), send: run });
      onWaiting(true);
    },
    flush: (skillId) => {
      pending.get(skillId)?.send();
    },
    flushAll: () => {
      for (const entry of pending.values()) entry.send();
    },
    hasPending: () => pending.size > 0,
  };
}

/**
The browser asks before it closes a page with a note that is still waiting for its pause.
*/
function usePendingWarning(notes: PendingNotes): void {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent): void => {
      if (notes.hasPending()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [notes]);
}

/**
Notes that wait for the pause in typing; they outlive the row, so a change of topic loses nothing.
*/
function usePendingNotes(): { readonly notes: PendingNotes; readonly isWaiting: boolean } {
  const [isWaiting, setWaiting] = useState(false);
  const [notes] = useState(() => createPendingNotes(setWaiting));
  useEffect(() => notes.flushAll, [notes]);
  usePendingWarning(notes);
  return { notes, isWaiting };
}

type Listener = (skillId: string) => void;

export interface Refusals {
  readonly report: Listener;
  readonly subscribe: (listener: Listener) => () => void;
}

/**
A refusal is an event and not a state: the same skill can be edited again afterwards.
*/
export function createRefusals(): Refusals {
  const listeners = new Set<Listener>();
  return {
    report: (skillId) => {
      for (const listener of listeners) listener(skillId);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const RefusalsContext = createContext(createRefusals().subscribe);

/**
A refused change leaves the screen, so that the person sees what the server has.
*/
function useRefusedDrafts(notes: PendingNotes, setDrafts: Dispatch<SetStateAction<Drafts>>): void {
  const subscribe = useContext(RefusalsContext);
  useEffect(
    () =>
      subscribe((skillId) => {
        notes.drop(skillId);
        setDrafts((old) => new Map([...old].filter(([id]) => id !== skillId)));
      }),
    [subscribe, notes, setDrafts],
  );
}

interface EditorSource {
  readonly isLead: boolean;
  readonly notes: PendingNotes;
  readonly apply: (item: Item, patch: Patch) => void;
  readonly forget: Editor["forget"];
  readonly onChange: SheetActions["onChange"];
}

function editorOf({ isLead, notes, apply, forget, onChange }: EditorSource): Editor {
  const commit = (item: Item, patch: Patch): void => {
    apply(item, patch);
    // The waiting note is not part of this change, so it goes now and is not lost.
    notes.flush(item.id);
    onChange(toChange(item.id, patch, isLead));
  };
  return {
    ...valueEdits(commit),
    write: (item, note) => {
      apply(item, { note });
      notes.wait(item.id, () => {
        onChange(toChange(item.id, { note }, isLead));
      });
    },
    flush: notes.flush,
    flushAll: notes.flushAll,
    forget,
  };
}

type Commit = (item: Item, patch: Patch) => void;

function valueEdits(
  commit: Commit,
): Pick<Editor, "rate" | "clear" | "toggleCannot" | "markCannot" | "restore"> {
  return {
    rate: (item, value) => {
      // The reason belonged to the refusal: it must not turn into a note on the mark.
      commit(item, { value, cannotRate: false, ...(item.cannotRate && { note: "" }) });
    },
    clear: (item) => {
      commit(item, { value: null });
    },
    toggleCannot: (item) => {
      // Words about a mark are no reason of a refusal, and the other way round.
      commit(
        item,
        item.cannotRate
          ? { cannotRate: false, note: "" }
          : { cannotRate: true, value: null, note: "" },
      );
    },
    markCannot: (item, reason) => {
      commit(item, { value: null, cannotRate: true, note: reason });
    },
    restore: (item, patch) => {
      commit(item, patch);
    },
  };
}

/**
Once the queue has nothing on its way, fresh data takes over the drafts it already shows. Only the arrival of
data does this: older data may still equal a draft that was just saved.
*/
function useFreshData(
  base: readonly Item[],
  saveState: SheetActions["saveState"],
  setDrafts: Dispatch<SetStateAction<Drafts>>,
): void {
  const [seen, setSeen] = useState(base);
  if (seen === base) return;
  setSeen(base);
  if (saveState === "saved" || saveState === "refused") {
    setDrafts((old) => pruneDrafts(old, base));
  }
}

interface DraftSource {
  /**
  The same array until the server sends new data.
  */
  readonly base: readonly Item[];
  readonly isLead: boolean;
  readonly actions: SheetActions;
}

/**
What the person has typed lies over what the server sent.
*/
export function useDrafts({ base, isLead, actions }: DraftSource): {
  readonly items: readonly Item[];
  readonly editor: Editor;
  /**
  Something typed has not reached the queue yet.
  */
  readonly isWaiting: boolean;
} {
  const [drafts, setDrafts] = useState<Drafts>(() => new Map());
  const { notes, isWaiting } = usePendingNotes();
  useRefusedDrafts(notes, setDrafts);
  useFreshData(base, actions.saveState, setDrafts);
  const apply = (item: Item, patch: Patch): void => {
    setDrafts((old) => new Map(old).set(item.id, { ...old.get(item.id), ...patch }));
  };
  const forget = (skillIds: readonly string[]): void => {
    setDrafts((old) => new Map([...old].filter(([id]) => !skillIds.includes(id))));
  };
  return {
    items: base.map((item) => ({ ...item, ...drafts.get(item.id) })),
    editor: editorOf({ isLead, notes, apply, forget, onChange: actions.onChange }),
    isWaiting,
  };
}
