"use client";

import { type JSX, type RefObject, useEffect, useRef } from "react";

import type { PastSending } from "../../contract/sheet.ts";
import { skillWord } from "./model.ts";

export interface PastSendsProperties {
  readonly sends: readonly PastSending[];
}

/**
The open list floats over the page, so a press beside it or Escape puts it away.
*/
function useDismiss(): RefObject<HTMLDetailsElement | null> {
  const list = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (): void => {
      if (list.current !== null) list.current.open = false;
    };
    const onPress = (event: PointerEvent): void => {
      if (!(event.target instanceof Node && list.current?.contains(event.target) === true)) close();
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPress);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPress);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return list;
}

/**
What the viewer has sent before, under one folded line; whoever has sent nothing sees no line at all.
However many sends there are, the list moves nothing on the page and scrolls inside itself.
*/
export function PastSends({ sends }: PastSendsProperties): JSX.Element | null {
  const list = useDismiss();
  if (sends.length === 0) return null;
  return (
    <details className="past-sends small" ref={list}>
      <summary>Прошлые отправки: {sends.length}</summary>
      <ul>
        {sends.map(({ at, skills }, index) => (
          <li key={sends.length - index}>
            {at} · <span className="amount">{`${String(skills)} ${skillWord(skills)}`}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
