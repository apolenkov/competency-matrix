import { type Dispatch, type SetStateAction, useEffect, useState } from "react";

import { pickActive, topicId } from "./model.ts";

/**
Pixels that excuse the rounding of a scroll position at the end of the page.
*/
const SCROLL_SLACK = 4;

/**
A strip in the upper part of the window: the topic that crosses it is the one on the screen.
It starts under the stuck sheet head, where the end of the previous topic hides after a jump.
*/
function gapUnderHead(topics: readonly string[]): number {
  const first = document.querySelector(`#${CSS.escape(topicId(topics[0] ?? ""))}`);
  const margin = first === null ? "" : getComputedStyle(first).scrollMarginTop;
  return Number(margin.replace("px", "")) + 2;
}

/**
Whether the page has reached its end: the last topics sit below the strip and cross the window.
*/
function isAtPageEnd(): boolean {
  const root = document.documentElement;
  return (
    root.scrollHeight - window.innerHeight > SCROLL_SLACK &&
    window.scrollY + window.innerHeight >= root.scrollHeight - SCROLL_SLACK
  );
}

function split(joined: string): string[] {
  return joined === "" ? [] : joined.split("\n");
}

function topicOf(target: EventTarget): string | undefined {
  return target instanceof HTMLElement ? target.dataset.topic : undefined;
}

function mark(seen: Set<string>, entry: IntersectionObserverEntry): void {
  const name = topicOf(entry.target);
  if (name === undefined) return;
  if (entry.isIntersecting) seen.add(name);
  else seen.delete(name);
}

interface Watching {
  readonly topics: readonly string[];
  readonly seen: Set<string>;
  readonly report: () => void;
  readonly rootMargin: string;
}

/**
Watches every topic section against one root box and keeps the set of the crossing ones.
*/
function watchSet({ topics, seen, report, rootMargin }: Watching): IntersectionObserver {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) mark(seen, entry);
      report();
    },
    { rootMargin },
  );
  for (const topic of topics) {
    const element = document.querySelector<HTMLElement>(`#${CSS.escape(topicId(topic))}`);
    if (element !== null) observer.observe(element);
  }
  return observer;
}

/**
Watches the strip near the top and the whole window below the head, and reports both.
*/
function watchTopics(joined: string, setActive: Dispatch<SetStateAction<string>>): () => void {
  const topics = split(joined);
  const onStrip = new Set<string>();
  const onScreen = new Set<string>();
  const report = (): void => {
    const next = pickActive(topics, { onStrip, onScreen, atBottom: isAtPageEnd() });
    if (next !== "") setActive(next);
  };
  const under = `-${String(gapUnderHead(topics))}px`;
  const strip = watchSet({ topics, seen: onStrip, report, rootMargin: `${under} 0px -60% 0px` });
  const screen = watchSet({ topics, seen: onScreen, report, rootMargin: `${under} 0px 0px 0px` });
  window.addEventListener("scroll", report, { passive: true });
  window.addEventListener("resize", report);
  setActive((old) => (topics.includes(old) ? old : (topics[0] ?? "")));
  return () => {
    strip.disconnect();
    screen.disconnect();
    window.removeEventListener("scroll", report);
    window.removeEventListener("resize", report);
  };
}

/**
Which topic the person is looking at: the strip decides while scrolling, the screen bottom decides at the end.
*/
export function useActiveTopic(names: readonly string[]): string {
  const joined = names.join("\n");
  const [active, setActive] = useState(names[0] ?? "");
  useEffect(() => watchTopics(joined, setActive), [joined]);
  return active;
}
