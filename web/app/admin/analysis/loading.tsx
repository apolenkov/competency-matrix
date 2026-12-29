"use client";

import "../../../ui/admin/analysis.css";

import { useSearchParams } from "next/navigation";
import { type JSX, Suspense } from "react";

import { AGREEMENT_FILTERS } from "../../../ui/admin/analysis-filters.ts";
import { Box, Lines, Repeat, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";

function Tools(): JSX.Element {
  return (
    <div className="al-tools">
      <div className="al-seg">
        {AGREEMENT_FILTERS.map(([key, title]) => (
          <span key={key} className="btn slim sk-ink">
            {title}
            <b>00</b>
          </span>
        ))}
      </div>
      <div className="al-side-tools">
        <div className="al-search">
          <div className="al-find">
            <Box height="2.6rem" />
          </div>
        </div>
      </div>
    </div>
  );
}

function AnalysisRow(): JSX.Element {
  return (
    <div className="al-row">
      <span className="al-name">
        <Box width="80%" />
      </span>
      <span className="al-scale">
        <Box />
      </span>
      <span className="al-num">
        <Box width="3rem" />
      </span>
      <span className="al-diffs">
        <Box />
      </span>
      <span className="al-verdict">
        <Box width="6rem" />
      </span>
    </div>
  );
}

function List(): JSX.Element {
  return (
    <>
      <Tools />
      <div className="al-card card">
        <div className="al-row al-head">
          <Box width="70%" />
          <Box />
        </div>
        <Repeat>
          <AnalysisRow />
        </Repeat>
      </div>
    </>
  );
}

function ScoreRow(): JSX.Element {
  return (
    <div className="al-role">
      <Box width="65%" />
      <div className="al-bar">
        <Box height="100%" />
      </div>
      <Box width="3rem" />
      <span className="al-role-l">
        <Box width="6rem" />
      </span>
    </div>
  );
}

function Scores(): JSX.Element {
  return (
    <>
      <div className="al-dscale">
        <div className="al-scale">
          <Box height="1.5rem" />
        </div>
        <div className="al-axis">
          <Box width="80%" />
        </div>
      </div>
      <div className="al-roles">
        <h3>
          <Box width="9rem" height="1lh" />
        </h3>
        <Repeat>
          <ScoreRow />
        </Repeat>
      </div>
    </>
  );
}

function Comparison(): JSX.Element {
  return (
    <div className="al-two">
      <aside className="card al-side">
        <Box width="7rem" height="2.75rem" />
        <Lines row="al-siderow" />
      </aside>
      <section className="card al-det">
        <div className="al-dh">
          <Box width="55%" height="1.75rem" />
          <Box width="5rem" height="2rem" />
        </div>
        <div className="al-about">
          <Box width="45%" height="1lh" />
        </div>
        <Scores />
      </section>
    </div>
  );
}

function Frame({ isSelected }: { readonly isSelected: boolean }): JSX.Element {
  return (
    <ScreenSkeleton title="Анализ" trail={isSelected}>
      <main className="wrap">{isSelected ? <Comparison /> : <List />}</main>
    </ScreenSkeleton>
  );
}

function FrameOfAddress(): JSX.Element {
  return <Frame isSelected={Boolean(useSearchParams().get("review"))} />;
}

// The address is unknown while the build prepares the page: until then the list stands in.
export default function AnalysisLoading(): JSX.Element {
  return (
    <Suspense fallback={<Frame isSelected={false} />}>
      <FrameOfAddress />
    </Suspense>
  );
}
