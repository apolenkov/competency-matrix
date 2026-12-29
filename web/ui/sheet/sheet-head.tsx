"use client";

import type { JSX } from "react";

import { isRoleSent, roleProgress } from "./model.ts";
import { Strip } from "./progress.tsx";
import type { SheetState } from "./use-sheet.ts";

export interface SheetHeadProperties {
  readonly state: SheetState;
  /**
  Whose sheet this is; the employee's own screen names none and its own words stand as the title.
  */
  readonly person: string | null;
}

/**
The one h1 of the sheet: the person's name on the reviewer's sheet, the employee's own words on
their own. On a phone the two-word title drops its first word and the rest opens in capital.
*/
function Title({ person }: { readonly person: string | null }): JSX.Element {
  return (
    <h1 className="htitle">
      {person ?? (
        <>
          <span className="dk">Моя </span>
          <span className="lt">самооценка</span>
        </>
      )}
    </h1>
  );
}

/**
One press that folds or unfolds every head of the canvas; its word says which it will do.
*/
function FoldAll({ state }: { readonly state: SheetState }): JSX.Element {
  return (
    <button type="button" className="btn slim" onClick={state.toggleAll}>
      {state.hasClosedHeads ? "Развернуть всё" : "Свернуть всё"}
    </button>
  );
}

/**
The filter of blanks: a sheet sent whole has none, and only a filter left on keeps its button to turn it off.
*/
function EmptyFilter({ state }: { readonly state: SheetState }): JSX.Element | null {
  if (isRoleSent(state.items) && !state.view.onlyEmpty) return null;
  return (
    <button
      type="button"
      className="btn slim"
      aria-pressed={state.view.onlyEmpty}
      aria-label="Только пустые"
      onClick={() => {
        state.toggleFilter("onlyEmpty");
      }}
    >
      <span className="dk">Только </span>
      <span className="lt">пустые</span>
    </button>
  );
}

/**
The press of the panel of topics and of the folds: the head keeps it while the canvas has no
column next to it. The fold-all stands here alone: one action — one place.
*/
function HeadButtons({ state }: { readonly state: SheetState }): JSX.Element {
  return (
    <div className="hacts">
      <button
        type="button"
        className="btn slim h-topics"
        aria-haspopup="dialog"
        onClick={(event) => {
          state.openPop({ kind: "panel", anchor: event.currentTarget });
        }}
      >
        Темы
      </button>
      <EmptyFilter state={state} />
      <FoldAll state={state} />
    </div>
  );
}

/**
The head stuck to the top: the one title of the page with the count next to it, the panel of
topics, the filter, the fold of everything, and the strip under them. It keeps the same wrap as
the content below, so nothing here stands wider than the canvas. The topics column takes the
place of the panel button on a wide screen, and nothing else stands here: the first skill of the
canvas follows the head at once, and on a phone the stuck part stays under 180 px.
*/
export function SheetHead({ state, person }: SheetHeadProperties): JSX.Element {
  const { done, total, left } = roleProgress(state.items);
  return (
    <section className="shead" aria-label="Ход оценки">
      <div className="wrap">
        <div className="hrow">
          <Title person={person} />
          <span className="sheet-count">
            <span className="cnt">
              <b>{String(done)}</b> из {String(total)}
            </span>
            {person === null && left > 0 && ` · ещё ${String(left)}`}
          </span>
          <HeadButtons state={state} />
        </div>
        <Strip state={state} />
      </div>
    </section>
  );
}
