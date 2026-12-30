import type { JSX } from "react";

import type { AdminSheet } from "../../contract/admin.ts";
import { Band, type Nav } from "../band.tsx";
import { EmptyPeople } from "./empty-people.tsx";
import { emptyAnalysisStep, summedUpLine } from "./model.ts";

export interface EmptyAnalysisProperties {
  readonly sheet: AdminSheet;
  readonly nav: Nav;
}

/**
The analysis page when there is nobody to analyze yet: what happened, and the one button
of the step that fills the screen — start an assessment, or put people into the teams.
*/
export function EmptyAnalysis({ sheet, nav }: EmptyAnalysisProperties): JSX.Element {
  const step = emptyAnalysisStep(sheet.period);
  return (
    <>
      <Band nav={nav} crumbs={[]} title="Анализ" sub={summedUpLine(sheet.closedOn)} />
      <main id="main-content" className="wrap ad-page">
        <EmptyPeople message={step.note} step={step} />
      </main>
    </>
  );
}
