"use client";

import Link from "next/link";
import { type JSX, type ReactNode, useState } from "react";

import { MOMENT_ZONE } from "../../contract/moment.ts";
import type { PastSending, SentLink, SheetActions } from "../../contract/sheet.ts";
import { saveTextOf, setNote, shownSaveState, undoneNote } from "./model.ts";
import { PastSends } from "./past-sends.tsx";
import type { SheetWord } from "./use-mass.ts";
import type { SheetState } from "./use-sheet.ts";

export { SIGNED_OUT_TEXT } from "./model.ts";

export interface FootProperties {
  readonly state: SheetState;
  /**
  Where saving stands and how to send the sheet; the bar reads the drafts out of the state itself.
  */
  readonly actions: SheetActions;
  readonly sends: readonly PastSending[];
  /**
  The buttons of the screen: jump, send, recall.
  */
  readonly right: ReactNode;
  /**
  What the screen asks before it sends: it takes the place of the whole bar.
  */
  readonly question?: ReactNode;
}

interface WordProperties {
  readonly word: SheetWord;
  readonly canUndo: boolean;
  readonly onUndo: () => void;
}

/**
What the last mass action did, in words.
*/
function wordText(word: SheetWord): string {
  if (word.kind === "set") return setNote(word.set, 0, word.cannot);
  return word.kind === "clear" ? `Очищено: ${String(word.count)}` : undoneNote(word.count);
}

/**
The report of the last mass press: a count and one undo.
*/
function WordLine({ word, canUndo, onUndo }: WordProperties): JSX.Element {
  return (
    <div className="word" role="status">
      <span>{wordText(word)}</span>
      {canUndo && (
        <button type="button" className="link" onClick={onUndo}>
          Отменить
        </button>
      )}
    </div>
  );
}

/**
The hour of the last save. It appears anew after every save, so the hour of its birth is the one.
*/
function SavedAt(): JSX.Element {
  const [at] = useState(() =>
    new Date().toLocaleTimeString("ru", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: MOMENT_ZONE,
    }),
  );
  return <span className="sub save-at">{at}</span>;
}

/**
The bar stuck to the bottom of the window: what saving does, what the last mass press did with
the way to undo it, and the buttons of the screen.
*/
export function Foot({ question, ...bar }: FootProperties): JSX.Element {
  const { state } = bar;
  const { word } = state;
  return (
    <footer className={state.isLead ? "sfoot" : "sfoot self-foot"}>
      {word !== null && <WordLine word={word} canUndo={state.canUndo} onUndo={state.undo} />}
      <div className="ask-place">
        <Bar {...bar} />
        {question}
      </div>
    </footer>
  );
}

function Bar({ state, actions, sends, right }: Omit<FootProperties, "question">): JSX.Element {
  const saveState = shownSaveState(actions.saveState, state.isWaiting);
  const isIdle = !state.isTouched && saveState === "saved";
  return (
    <div className="bar">
      <p className={`save sub${isIdle ? " idle" : ""}`}>{saveTextOf(saveState, state.isTouched)}</p>
      {state.isTouched && saveState === "saved" && <SavedAt />}
      <div className="acts">{right}</div>
      <PastSends sends={sends} />
    </div>
  );
}

export interface SentFootProperties {
  readonly text: string;
  readonly links: readonly SentLink[];
  readonly sends: readonly PastSending[];
  readonly back: { readonly title: string; readonly onPress: () => void } | null;
}

/**
The bar of an answer that has gone: one line, the next step and, while it is allowed, the way back to a change.
*/
export function SentFoot({ text, back, links, sends }: SentFootProperties): JSX.Element {
  return (
    <footer className="sfoot">
      <div className="bar">
        <p className="save sub">{text}</p>
        {links.map(({ href, title, isNext }) => (
          <Link
            key={href}
            href={href}
            className={isNext === true ? "btn p" : "link sent-link"}
            prefetch={false}
          >
            {title}
          </Link>
        ))}
        <div className="acts">
          {back !== null && (
            <button type="button" className="btn slim" onClick={back.onPress}>
              {back.title}
            </button>
          )}
        </div>
        <PastSends sends={sends} />
      </div>
    </footer>
  );
}
