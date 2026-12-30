"use client";

import "./sheet.css";
import "./sent.css";
import "./sheet-large.css";

import type { JSX, ReactNode } from "react";

import type { Nav } from "../band.tsx";
import { TopBar } from "../shell/top-bar.tsx";
import { Popovers, TocNav } from "./popovers.tsx";
import { FillArea, type FillPrevious } from "./progress.tsx";
import { RatingGuide } from "./rating-guide.tsx";
import { SheetBody } from "./sheet-body.tsx";
import { SheetHead } from "./sheet-head.tsx";
import type { SheetState } from "./use-sheet.ts";

export interface SheetFrameProperties {
  readonly state: SheetState;
  /**
  The menu line of the app: the sheet has no band head, its own stuck head carries the title.
  */
  readonly nav: Nav;
  /**
  Whose sheet this is: only the lead's shows a person, the employee's own names none.
  */
  readonly person: string | null;
  /**
  The offer to take last period's answers; the lead's own screen has none.
  It stands in the ordinary flow right under the stuck head, so the head stays low on a phone.
  */
  readonly fill: FillPrevious | null;
  /**
  What the screen adds above the canvas; the lead's "only the main skills". It flows under the
  stuck head and scrolls away with the page — the stuck head holds no note of its own.
  */
  readonly underHead?: ReactNode;
  /**
  What stands above the sheet.
  */
  readonly notice: ReactNode;
  /**
  What stands under the canvas in its column: it belongs to no topic, and no press of the sheet reaches it.
  */
  readonly below?: ReactNode;
  /**
  The bar stuck to the bottom of the window.
  */
  readonly foot: ReactNode;
}

/**
The frame of a rating sheet: the menu line, the stuck head, then the topics column and the
canvas side by side. On a wide page the column of topics stands to the left of the canvas and
sticks under the head; there the panel button in the head is hidden, and on a narrower page the
same list opens from that button as a panel.
*/
export function SheetFrame(properties: SheetFrameProperties): JSX.Element {
  const { state, nav, person, fill, underHead, notice, below, foot } = properties;
  return (
    <>
      <header className="band">
        <div className="band-bar">
          <div className="wrap">
            <TopBar {...nav} />
          </div>
        </div>
      </header>
      <SheetHead state={state} person={person} />
      <main id="main-content" className="wrap sheet-main">
        <RatingGuide />
        <FillArea state={state} fill={fill} />
        {underHead}
        {notice}
        <div className="cols">
          <TocNav state={state} isPanel={false} />
          <div>
            <SheetBody state={state} />
            {below}
          </div>
        </div>
        <Popovers state={state} />
      </main>
      {foot}
    </>
  );
}
