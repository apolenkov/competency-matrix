import "./section-tabs.css";

import { Fragment, type JSX, type ReactNode } from "react";

import type { SectionTab } from "./section-tabs.tsx";

interface Frame {
  readonly title?: string;
  readonly sub?: string;
  readonly tabs?: readonly SectionTab[];
  readonly trail?: boolean;
  readonly children: ReactNode;
}

interface Size {
  readonly width?: string;
  readonly height?: string;
}

export function Box({ width, height }: Size): JSX.Element {
  return <span className="sk-box" style={{ width, height }} />;
}

function Menu(): JSX.Element {
  return (
    <div className="band-bar">
      <div className="wrap">
        <div className="top">
          <span className="brand sk-ink">Матрица компетенций</span>
          <span className="burger sk-ink">Меню</span>
          <div className="nav">
            <Box width="6rem" />
            <Box width="6rem" />
            <Box width="6rem" />
            <div className="me">
              <Box width="9rem" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// The text measures the same line breaks as in Band, including a second row of tabs.
function Head({ title, sub, tabs, trail }: Omit<Frame, "children">): JSX.Element {
  return (
    <header className="band">
      <Menu />
      {title !== undefined && (
        <div className="wrap head">
          <div className="crumbs">{trail === true && <Box width="9rem" height="0.75rem" />}</div>
          <div className="head-line">
            <h1 className="sk-ink">{title}</h1>
            {sub !== undefined && <p className="sub sk-ink">{sub}</p>}
          </div>
          <div className="tabs">
            {tabs?.map((tab) => (
              <span className="sk-tab sk-ink" key={tab.href}>
                {tab.title}
              </span>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}

export function ScreenSkeleton({ children, ...head }: Frame): JSX.Element {
  return (
    <div className="sk">
      <span className="sr" role="status">
        Загрузка
      </span>
      <div className="sk-stage" aria-hidden="true" inert>
        <Head {...head} />
        {children}
      </div>
    </div>
  );
}

const ROW_COUNT = 6;

export function Repeat({
  children,
  count = ROW_COUNT,
}: {
  readonly children: ReactNode;
  readonly count?: number;
}): JSX.Element {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <Fragment key={index}>{children}</Fragment>
      ))}
    </>
  );
}

export function Lines({ row = "li" }: { readonly row?: string }): JSX.Element {
  return (
    <Repeat>
      <div className={row}>
        <Box width="48%" />
        <Box width="24%" />
      </div>
    </Repeat>
  );
}

export function LogRows(): JSX.Element {
  return (
    <ul className="ad-log">
      <Repeat>
        <li>
          <Box width="60%" height="1lh" />
          <Box width="25%" />
        </li>
      </Repeat>
    </ul>
  );
}
