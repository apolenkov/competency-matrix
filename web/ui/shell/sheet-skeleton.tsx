import "../sheet/sheet.css";
import "../sheet/sheet-large.css";

import type { JSX } from "react";

import { Box, Lines, Repeat, ScreenSkeleton } from "./skeleton.tsx";

interface SheetProperties {
  readonly isOwn?: boolean;
}

function SheetHead(): JSX.Element {
  return (
    <div className="shead">
      <div className="wrap">
        <div className="hrow">
          <h1 className="htitle sk-ink">Имя и фамилия</h1>
          <span className="sheet-count sk-ink">00 из 000</span>
          <div className="hacts">
            <span className="btn slim h-topics sk-ink">Темы</span>
            <span className="btn slim sk-ink">
              <span className="dk">Только</span>
              <span className="lt">пустые</span>
            </span>
            <span className="btn slim sk-ink">Свернуть всё</span>
          </div>
        </div>
        <div className="strip">
          <Box height="100%" />
        </div>
      </div>
    </div>
  );
}

function SheetFoot(): JSX.Element {
  return (
    <div className="sfoot">
      <div className="bar">
        <span className="save idle">
          <Box width="10rem" />
        </span>
        <span className="btn sk-ink">К пустым</span>
        <span className="btn sk-ink">Отправить</span>
      </div>
    </div>
  );
}

function Skill(): JSX.Element {
  return (
    <div className="row">
      <span className="nm">
        <Box width="70%" />
      </span>
      <Repeat count={4}>
        <span className="k">
          <Box height="100%" />
        </span>
      </Repeat>
    </div>
  );
}

export function SheetSkeleton({ isOwn = false }: SheetProperties): JSX.Element {
  return (
    <ScreenSkeleton>
      <SheetHead />
      <main className="wrap sheet-main">
        {isOwn ? (
          <div className="prev-fill">
            <span className="btn slim sk-ink">Взять прошлые ответы</span>
          </div>
        ) : (
          <span className="main-first sub small sk-ink">
            Только главные навыки, остальные можно оценить потом
          </span>
        )}
        <div className="cols">
          <aside className="toc">
            <Lines />
          </aside>
          <div className="card sheet">
            <Box height="3.5rem" />
            <Repeat>
              <Skill />
            </Repeat>
          </div>
        </div>
      </main>
      <SheetFoot />
    </ScreenSkeleton>
  );
}
