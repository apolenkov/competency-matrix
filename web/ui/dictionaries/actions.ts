/**
The calls the reference books make: only the finished procedures of the router.
*/
import type { DictionaryKind } from "../../contract/dictionaries.ts";
import type { ScreenActions } from "../admin/use-screen-actions.ts";
import type { EntryPayload } from "./model.ts";

function didSaveEntryRow(control: ScreenActions, payload: EntryPayload): Promise<boolean> {
  return control.didAct((api) => api.saveEntry.mutate(payload));
}

interface MoveTarget {
  readonly kind: DictionaryKind;
  readonly id: string;
  readonly step: -1 | 1;
}

function didMoveEntryRow(control: ScreenActions, target: MoveTarget): Promise<boolean> {
  return control.didAct((api) => api.moveEntry.mutate(target));
}

interface DropTarget {
  readonly kind: DictionaryKind;
  readonly id: string;
  /**
  Where the holders go; absent for a value nobody holds.
  */
  readonly replacementId?: string;
}

function didDropEntryRow(control: ScreenActions, target: DropTarget): Promise<boolean> {
  const { replacementId, ...rest } = target;
  return control.didAct((api) =>
    api.deleteEntry.mutate({ ...rest, ...(replacementId !== undefined && { replacementId }) }),
  );
}

export {
  didDropEntryRow as dropEntryRow,
  didMoveEntryRow as moveEntryRow,
  didSaveEntryRow as saveEntryRow,
};
