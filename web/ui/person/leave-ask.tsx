"use client";

import { useRouter } from "next/navigation";
import { type JSX, useLayoutEffect, useRef, useState } from "react";

import { ConfirmLine } from "../shell/confirm-line.tsx";
import { holdHistory } from "../shell/history-gate.ts";
import { LEAVE_HELD } from "../shell/top-bar.tsx";
import { historyPosition, holdTrip } from "./card-history.ts";

function isPlain(event: MouseEvent): boolean {
  const keys = [event.ctrlKey, event.metaKey, event.shiftKey, event.altKey];
  return event.button === 0 && !keys.includes(true);
}

/**
The link of this app that the press would follow in this very tab.
*/
function innerLink(event: MouseEvent): HTMLAnchorElement | null {
  if (!isPlain(event) || !(event.target instanceof Element)) return null;
  const link = event.target.closest<HTMLAnchorElement>("a[href]");
  const isInner = link?.origin === location.origin && link.target !== "_blank";
  return isInner ? link : null;
}

/**
Where the held way leads: the address of a link, or the steps of a press on "back" or "forward".
*/
type Held = string | number;

/**
The place of this entry in the history; null in a browser without the Navigation API.
*/
function entry(): ReturnType<typeof historyPosition> {
  return "navigation" in globalThis ? historyPosition(globalThis.navigation.currentEntry) : null;
}

/**
The press is kept from the link's own handler, which would move to the next screen at once.
*/
function holdLinks(ask: (held: Held) => void): () => void {
  const hold = (event: MouseEvent): void => {
    const link = innerLink(event);
    if (link === null) return;
    event.preventDefault();
    event.stopPropagation();
    ask(link.href);
  };
  globalThis.addEventListener("click", hold, { capture: true });
  return () => {
    globalThis.removeEventListener("click", hold, { capture: true });
  };
}

/**
How far this entry stands from the card; null when the browser does not tell.
*/
function stepsFrom(card: ReturnType<typeof entry>): number | null {
  const now = entry();
  return card === null || now === null ? null : now.index - card.index;
}

interface StepsHold {
  /**
  Takes the agreed steps; a card still on the screen after them is held again.
  */
  readonly go: (steps: number) => void;
  readonly release: () => void;
}

interface Card {
  /**
  Brings the history back to the card and asks there.
  */
  readonly returnTo: (event: PopStateEvent) => void;
  /**
  The card stands on this entry from now on.
  */
  readonly stand: () => void;
}

/**
"Back" and "forward" have moved the history by the time they are heard: the router is kept from hearing it,
the history returns to the card, and the question is asked there. Nothing is added to the history.
*/
function cardInHistory(ask: (held: Held) => void): Card {
  let card = entry();
  const step = holdTrip(ask, (steps) => {
    // Two relative returns in flight can overshoot the card when it has forward history.
    if (card === null) history.go(steps);
    else globalThis.navigation.traverseTo(card.key);
  });
  const returnTo = (event: PopStateEvent): void => {
    // The gate hears the step first: the router never does.
    event.stopImmediatePropagation();
    step(stepsFrom(card));
  };
  const stand = (): void => {
    card = entry();
  };
  return { returnTo, stand };
}

function holdSteps(ask: (held: Held) => void): StepsHold {
  const card = cardInHistory(ask);
  let isAgreed = false;
  const release = holdHistory((event) => {
    if (isAgreed) card.stand();
    else card.returnTo(event);
    isAgreed = false;
  });
  const go = (steps: number): void => {
    isAgreed = true;
    history.go(steps);
  };
  return { go, release };
}

/**
While something is unsaved, holds every way off the card and remembers where it led; the browser
itself asks before the tab is closed or reloaded.
*/
function useHeldWay(isDirty: boolean) {
  const [held, setHeld] = useState<Held | null>(null);
  const go = useRef<StepsHold["go"] | null>(null);
  // Install all three guards before the browser can deliver the next navigation.
  useLayoutEffect(() => {
    if (!isDirty) return;
    const ask = (way: Held): void => {
      setHeld(way);
      globalThis.dispatchEvent(new Event(LEAVE_HELD));
    };
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    const releaseLinks = holdLinks(ask);
    const steps = holdSteps(ask);
    go.current = steps.go;
    globalThis.addEventListener("beforeunload", warn);
    return () => {
      releaseLinks();
      steps.release();
      globalThis.removeEventListener("beforeunload", warn);
    };
  }, [isDirty]);
  return { held, setHeld, go };
}

/**
The question before the card is left with unsaved changes.
*/
export function LeaveAsk({ isDirty }: { readonly isDirty: boolean }): JSX.Element | null {
  const router = useRouter();
  const { held, setHeld, go } = useHeldWay(isDirty);
  if (held === null) return null;
  const stay = (): void => {
    setHeld(null);
  };
  const leave = (): void => {
    stay();
    if (typeof held === "number") {
      go.current?.(held);
      return;
    }
    const { pathname, search, hash } = new URL(held);
    router.push(`${pathname}${search}${hash}`);
  };
  return (
    <ConfirmLine
      question="Изменения не сохранены. Уйти без сохранения?"
      confirmLabel="Уйти"
      cancelLabel="Остаться"
      isBusy={false}
      onConfirm={leave}
      onCancel={stay}
    />
  );
}
