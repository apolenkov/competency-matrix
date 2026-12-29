"use client";

import { type JSX, type ReactNode, useMemo, useState } from "react";

import type { SelfSheet, SheetActions } from "../../contract/sheet.ts";
import type { Nav } from "../band.tsx";
import { Foot } from "./foot.tsx";
import { type Item, revertIds, roleProgress } from "./model.ts";
import type { FillPrevious } from "./progress.tsx";
import { SheetFrame } from "./sheet-frame.tsx";
import { type SheetState, useSheet } from "./use-sheet.ts";

export interface SelfSheetScreenProperties {
  readonly sheet: SelfSheet;
  readonly actions: SheetActions;
  /**
  Copies the answers of the last period into the empty skills and names the skills it wrote.
  */
  readonly onTakePrevious: () => Promise<readonly string[]>;
  readonly nav: Nav;
  readonly notice?: ReactNode;
  /**
  What stands under the rated rows; a function is called with the current state.
  */
  readonly below?: ReactNode | ((state: SheetState) => ReactNode);
}

function toItem(skill: SelfSheet["skills"][number]): Item {
  return { ...skill, sent: false, cannotRate: false, main: false };
}

interface Take {
  readonly filled: readonly string[];
  readonly edited: ReadonlySet<string>;
  readonly noteEdit: (skillId: string) => void;
  readonly start: () => void;
  readonly took: (ids: readonly string[]) => void;
  readonly undo: () => void;
}

/**
Which rows the take button wrote and which of them the person has changed since: exactly these and
nothing else may go back. Every change of the sheet is named to `noteEdit`, clicks and keys alike.
`start` forgets the changes made before the press; a mark put while the request is still on its way
stays the person's own, so the undo never clears it.
*/
function useTake(): Take {
  const [filled, setFilled] = useState<readonly string[]>([]);
  const [edited, setEdited] = useState<ReadonlySet<string>>(() => new Set());
  return {
    filled,
    edited,
    noteEdit: (skillId) => {
      setEdited((old) => (old.has(skillId) ? old : new Set([...old, skillId])));
    },
    start: () => {
      setEdited(new Set());
    },
    took: (ids) => {
      setFilled(ids);
    },
    undo: () => {
      setEdited(new Set());
      setFilled([]);
    },
  };
}

interface FillSource {
  readonly sheet: SelfSheet;
  readonly filled: number;
  readonly onFill: () => void;
  readonly onRevert: () => void;
}

function askOf(sheet: SelfSheet, onFill: () => void): FillPrevious | null {
  return sheet.canTakePrevious && sheet.previousTitle !== null
    ? { stage: "ask", period: sheet.previousTitle, onFill }
    : null;
}

function fillOf({ sheet, filled, onFill, onRevert }: FillSource): FillPrevious | null {
  return filled > 0 ? { stage: "filled", count: filled, onRevert } : askOf(sheet, onFill);
}

/**
After an undo the rows still carry an empty draft that would hide the copied answers.
*/
function keepTaken(take: Take, editor: SheetState["editor"], ids: readonly string[]): void {
  if (ids.length === 0) return;
  editor.forget(ids);
  take.took(ids);
}

/**
The offer to take last period's answers and the way to give exactly those back again.
*/
function clearTaken(state: SheetState, take: Take): void {
  for (const id of revertIds(take.filled, take.edited)) {
    const row = state.items.find((item) => item.id === id);
    if (row !== undefined) state.editor.clear(row);
  }
}

function useFill({
  sheet,
  state,
  take,
  onTakePrevious,
}: {
  readonly sheet: SelfSheet;
  readonly state: SheetState;
  readonly take: Take;
  readonly onTakePrevious: () => Promise<readonly string[]>;
}): FillPrevious | null {
  const onFill = (): void => {
    // The server copies over what it already holds: a pending draft would be lost under the copy.
    state.editor.flushAll();
    take.start();
    void onTakePrevious().then((ids) => {
      keepTaken(take, state.editor, ids);
    });
  };
  const onRevert = (): void => {
    clearTaken(state, take);
    take.undo();
  };
  return fillOf({
    sheet,
    filled: take.filled.length,
    onFill,
    onRevert,
  });
}

interface FootSource {
  readonly state: SheetState;
  readonly actions: SheetActions;
}

/**
Opens the history details and moves the focus into it; the browser then jumps to the anchor itself,
so the hash still changes. The summary keeps its native click: it is clicked here, and only while
the panel is still closed, so an open panel never snaps shut.
*/
function revealHistory(): void {
  const panel = document.querySelector("#sheet-history");
  if (panel === null) return;
  if (panel instanceof HTMLDetailsElement) panel.open = true;
  panel.querySelector("summary")?.focus();
}

/**
The stuck bar: saving on the left; on the right the promise that nothing is lost and, while blanks
are left, the red way to the next one.
*/
function SelfFoot({ state, actions }: FootSource): JSX.Element {
  const { left } = roleProgress(state.items);
  const right = (
    <>
      <a className="link" href="#sheet-history" onClick={revealHistory}>
        История
      </a>
      {left > 0 && (
        <button type="button" className="btn p" onClick={state.jumpToEmpty}>
          {`К пустому · ${String(left)}`}
        </button>
      )}
    </>
  );
  return <Foot state={state} actions={actions} sends={[]} right={right} />;
}

interface NoticeProperties {
  readonly extra?: ReactNode;
}

/**
What stands above the rows: the fixed word about autosave, then whatever the screen adds.
*/
function SelfNotice({ extra }: NoticeProperties): JSX.Element {
  return (
    <>
      <p className="sub self-save-note">
        Изменения сохраняются автоматически. Выданные итоги остаются прежними.
      </p>
      {extra}
    </>
  );
}

function SelfContent(properties: SelfSheetScreenProperties): JSX.Element {
  const { sheet, actions, notice } = properties;
  const skills = useMemo(() => sheet.skills.map((skill) => toItem(skill)), [sheet.skills]);
  const take = useTake();
  const state = useSheet({
    isLead: false,
    topicAbout: sheet.topicAbout,
    skills,
    actions,
    storageKey: `self:${sheet.reviewId}`,
    onEdit: take.noteEdit,
  });
  const fill = useFill({ sheet, state, take, onTakePrevious: properties.onTakePrevious });
  const below = typeof properties.below === "function" ? properties.below(state) : properties.below;
  return (
    <SheetFrame
      state={state}
      nav={properties.nav}
      person={null}
      fill={fill}
      notice={<SelfNotice extra={notice} />}
      below={below}
      foot={<SelfFoot state={state} actions={actions} />}
    />
  );
}

/**
The screen of an employee's own rating: the editable form, even after the result is issued.
*/
export function SelfSheetScreen(properties: SelfSheetScreenProperties): JSX.Element {
  const { sheet } = properties;
  return <SelfContent key={sheet.reviewId} {...properties} />;
}
