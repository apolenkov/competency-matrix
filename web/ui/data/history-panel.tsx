import { type JSX, useEffect, useState } from "react";

import type { RestorePreview, SheetRevision } from "../../contract/sheet-history.ts";
import { RevisionList, type RevisionListProperties } from "../sheet/revision-list.tsx";
import type { SheetState } from "../sheet/use-sheet.ts";
import type { SheetControl } from "./use-sheet-actions.ts";

interface Panel {
  readonly revisions: readonly SheetRevision[];
  readonly state: SheetState;
  readonly control: SheetControl;
  readonly onRestored: () => void;
}

type RestoreFlow = Omit<RevisionListProperties, "revisions">;

/**
Everything a handler touches: the values of one render plus the setters it calls.
*/
interface FlowState {
  readonly control: SheetControl;
  readonly current: RestorePreview | null;
  readonly isPending: boolean;
  readonly busy: boolean;
  readonly setBusy: (isBusy: boolean) => void;
  readonly setPreview: (preview: RestorePreview | null) => void;
  readonly onRestored: () => void;
}

/**
A preview may confirm only while nothing is pending: the pending check stands first,
the identifiers are compared after it.
*/
function confirmable(
  preview: RestorePreview | null,
  latestId: string | undefined,
  isPending: boolean,
): RestorePreview | null {
  if (isPending) return null;
  return preview?.expected === latestId ? preview : null;
}

function takePreview(flow: FlowState, id: string): void {
  flow.setBusy(true);
  void flow.control.compare(id).then((result) => {
    flow.setPreview(result ?? null);
    flow.setBusy(false);
  });
}

function finishRestore(flow: FlowState, ids: readonly string[] | undefined): void {
  flow.setBusy(false);
  flow.setPreview(null);
  if (ids !== undefined) flow.onRestored();
}

/**
The confirmation: pending work, a running call or a preview that no longer matches
the newest record all stop it.
*/
function makeRestorer(flow: FlowState): () => void {
  return (): void => {
    const current = flow.current;
    if (current === null || flow.isPending || flow.busy) return;
    flow.setBusy(true);
    void flow.control.restore(current).then((ids) => {
      finishRestore(flow, ids);
    });
  };
}

/**
Holds the preview-and-restore handlers together with the state they drive, so that
the panel itself only renders.
*/
function useRestoreFlow({ revisions, state, control, onRestored }: Panel): RestoreFlow {
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const isPending = state.isWaiting || control.actions.saveState !== "saved";
  const current = confirmable(preview, revisions[0]?.id, isPending);
  const flow: FlowState = { control, current, isPending, busy, setBusy, setPreview, onRestored };
  return {
    preview: current,
    busy: busy || isPending,
    onPreview: (id: string): void => {
      takePreview(flow, id);
    },
    onRestore: makeRestorer(flow),
    onCancel: (): void => {
      setPreview(null);
    },
  };
}

export function HistoryPanel({ revisions, state, control, onRestored }: Panel): JSX.Element {
  const flow = useRestoreFlow({ revisions, state, control, onRestored });
  useEffect(() => {
    if (globalThis.location.hash !== "#sheet-history") return;
    const panel = document.querySelector<HTMLDetailsElement>("#sheet-history");
    if (panel === null) return;
    panel.open = true;
    panel.scrollIntoView({ block: "start" });
  }, []);
  return (
    <details className="card history-panel" id="sheet-history">
      <summary>История самооценки</summary>
      <RevisionList revisions={revisions} {...flow} />
    </details>
  );
}
