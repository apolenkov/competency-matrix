"use client";

import "./analysis.css";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type JSX, type ReactNode, useState } from "react";

import type { AdminRow, AdminSheet, RatingsView } from "../../contract/admin.ts";
import { Band, type Nav } from "../band.tsx";
import { useOutsideAddress } from "../data/use-outside-address.ts";
import { AnalysisDetail } from "./analysis-detail.tsx";
import { AnalysisList, AnalysisSide } from "./analysis-list.tsx";
import {
  analysisHref,
  type DiffFilter,
  type LevelZone,
  levelZones,
  listHref,
  parseDiff,
  parseView,
  summedUpLine,
  type TalkAccess,
  type ViewState,
} from "./model.ts";
import { Problem } from "./problem.tsx";
import { type ScreenActions, useScreenActions } from "./use-screen-actions.ts";

export interface AnalysisChoice {
  readonly row: AdminRow;
  readonly view: RatingsView | null;
  readonly viewProblem: string;
  readonly talk: TalkAccess;
}

export interface AnalysisScreenProperties {
  readonly sheet: AdminSheet;
  readonly nav: Nav;
  readonly viewerId: string;
  /**
  Null until a person is chosen: the screen opens nobody's ratings by itself.
  */
  readonly selected: AnalysisChoice | null;
}

interface ScreenBodyProperties {
  readonly sheet: AdminSheet;
  readonly zones: readonly LevelZone[];
  readonly control: ScreenActions;
  readonly view: ViewState;
  readonly diff: DiffFilter;
  readonly onDiff: (filter: DiffFilter) => void;
}

interface AnalysisChosenProperties extends ScreenBodyProperties {
  readonly selected: AnalysisChoice;
}

interface AnalysisBodyProperties extends ScreenBodyProperties {
  readonly selected: AnalysisChoice | null;
  readonly onChange: (next: Partial<ViewState>) => void;
}

function Frame({ problem, children }: { readonly problem: string; readonly children: ReactNode }) {
  return (
    <main id="main-content" className="wrap ad-page">
      <Problem text={problem} />
      {children}
    </main>
  );
}

function AnalysisChosen(properties: AnalysisChosenProperties): JSX.Element {
  const { sheet, selected, zones, control, view, diff, onDiff } = properties;
  return (
    <Frame problem={control.problem}>
      <div className="al-two">
        <AnalysisSide sheet={sheet} selectedId={selected.row.reviewId} view={view} />
        <div className="al-main">
          <Link className="btn al-back al-phone" href={listHref(view)}>
            ← Все люди
          </Link>
          <AnalysisDetail
            row={selected.row}
            isClosed={sheet.closedOn !== null}
            view={selected.view}
            viewProblem={selected.viewProblem}
            talk={selected.talk}
            control={control}
            zones={zones}
            diff={diff}
            onDiff={onDiff}
          />
        </div>
      </div>
    </Frame>
  );
}

function AnalysisBody(properties: AnalysisBodyProperties): JSX.Element {
  const { sheet, selected, zones, control, view, onChange } = properties;
  if (selected !== null) return <AnalysisChosen {...properties} selected={selected} />;
  return (
    <Frame problem={control.problem}>
      <AnalysisList sheet={sheet} zones={zones} view={view} onChange={onChange} />
    </Frame>
  );
}

/**
The chosen person, filter, search and order live in the address of this page. A press writes the
address beside the screen and does not fetch the page again, so «back» and a refresh return to
the same place. «Back» may open the screen with the page data of an older address, so the first
state comes from the address as well.
*/
function useAddress(personId: string | null) {
  const query = Object.fromEntries(useSearchParams());
  const [view, setView] = useState<ViewState>(() => parseView(query));
  const [diff, setDiff] = useState<DiffFilter>(() => parseDiff(query.diff));
  // The menu leads to the same screen with a clean address: the filters must follow it.
  const noteOwn = useOutsideAddress((words) => {
    const next = Object.fromEntries(words);
    setView(parseView(next));
    setDiff(parseDiff(next.diff));
  });
  const keep = (next: ViewState, nextDiff: DiffFilter): void => {
    const href = analysisHref({ review: personId, view: next, diff: nextDiff });
    noteOwn(href);
    globalThis.history.replaceState(null, "", href);
  };
  return {
    view,
    diff,
    onChange: (next: Partial<ViewState>): void => {
      const merged = { ...view, ...next };
      setView(merged);
      keep(merged, diff);
    },
    onDiff: (next: DiffFilter): void => {
      setDiff(next);
      keep(view, next);
    },
  };
}

export function AnalysisScreen(properties: AnalysisScreenProperties): JSX.Element {
  const { sheet, nav, viewerId, selected } = properties;
  const control = useScreenActions(viewerId);
  const address = useAddress(selected?.row.reviewId ?? null);
  return (
    <>
      <Band nav={nav} crumbs={[]} title="Анализ" sub={summedUpLine(sheet.closedOn)} />
      <AnalysisBody
        sheet={sheet}
        selected={selected}
        zones={levelZones(sheet.thresholds)}
        control={control}
        {...address}
      />
    </>
  );
}
