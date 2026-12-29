import type { JSX } from "react";

import {
  filledLabel,
  firstView,
  roleProgress,
  sectionsOf,
  type Topic,
  topicNote,
} from "./model.ts";
import type { SheetState } from "./use-sheet.ts";

const PERCENT = 100;

function TopicFill({ topic }: { readonly topic: Topic }): JSX.Element | null {
  return topic.total === 0 ? null : (
    <b style={{ width: `${String((topic.done / topic.total) * PERCENT)}%` }} />
  );
}

/**
Filling the empty skills with the answers of last time. `ask` names the period the button takes
from; `filled` counts the rows the button has just written and offers to give them back.
*/
export type FillPrevious =
  | { readonly stage: "ask"; readonly period: string; readonly onFill: () => void }
  | { readonly stage: "filled"; readonly count: number; readonly onRevert: () => void };

export interface FillAreaProperties {
  readonly state: SheetState;
  readonly fill: FillPrevious | null;
}

/**
Each part spans the required skills of one topic. Optional topics only mark the current position.
*/
export function Strip({ state }: { readonly state: SheetState }): JSX.Element {
  const topics = sectionsOf(state.items, firstView()).filter(
    (topic) => topic.total > 0 || topic.name === state.active,
  );
  const { done, total } = roleProgress(state.items);
  return (
    <div
      className="strip"
      role="progressbar"
      aria-label={`Заполнено ${String(done)} из ${String(total)}`}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      {topics.map((topic) => (
        <i
          key={topic.name}
          className={topic.name === state.active ? "cur" : undefined}
          title={topic.total === 0 ? topic.name : `${topic.name} — ${topicNote(topic)}`}
          style={{ flexGrow: topic.total }}
        >
          <TopicFill topic={topic} />
        </i>
      ))}
    </div>
  );
}

/**
Inside the words the month starts with a small letter.
*/
function inWords(period: string): string {
  return `${period.charAt(0).toLowerCase()}${period.slice(1)}`;
}

interface TakeAreaSource {
  readonly period: string;
  readonly onFill: () => void;
}

/**
The offer to take the answers of last time; it stands only while the sheet still has empty skills.
*/
function TakeArea({ period, onFill }: TakeAreaSource): JSX.Element {
  return (
    <div className="prev-fill">
      <button type="button" className="btn slim" onClick={onFill}>
        <span>
          Взять <span className="room">мои оценки </span>за {inWords(period)}
          <span className="room">, потом поправить</span>
        </span>
      </button>
    </div>
  );
}

interface FilledAreaSource {
  readonly count: number;
  readonly onRevert: () => void;
}

/**
What the take button has just written, with the way to give those answers back.
*/
function FilledArea({ count, onRevert }: FilledAreaSource): JSX.Element {
  return (
    <div className="prev-fill">
      <p className="sub small" role="status">
        {filledLabel(count)}
      </p>
      <button type="button" className="btn slim" onClick={onRevert}>
        Вернуть
      </button>
    </div>
  );
}

/**
The take offer stands in the ordinary flow right under the stuck head: on a phone the head has
to stay low, and these controls are not needed while the person scrolls the canvas.
*/
export function FillArea({ state, fill }: FillAreaProperties): JSX.Element | null {
  if (fill === null) return null;
  /*
  A sent sheet has nothing to take and nothing to give back: the filled stage looks at
  the sending too, so the undo button does not outlive the sending.
  */
  if (state.items.length > 0 && state.items.every((item) => item.sent)) return null;
  if (fill.stage === "filled") return <FilledArea count={fill.count} onRevert={fill.onRevert} />;
  const { left: empty } = roleProgress(state.items);
  return empty > 0 ? <TakeArea period={fill.period} onFill={fill.onFill} /> : null;
}
