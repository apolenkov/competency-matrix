"use client";

import { usePathname } from "next/navigation";
import type { JSX } from "react";
import { useEffect, useRef } from "react";

/**
How far the lit section stands from the edge of the menu line.
*/
const EDGE = 16;

/**
The line of sections is one scrollable line everywhere: on a phone it runs wider than the
window, so the line pulls the lit section into sight, the way the prototype does it. It does so
again when the line or a section changes its size: a larger text or a late font moves them.
*/
export function KeepCurrent(): JSX.Element {
  const mark = useRef<HTMLSpanElement>(null);
  const path = usePathname();
  useEffect(() => {
    const line = mark.current?.parentElement;
    if (!line) {
      return;
    }
    const watch = new ResizeObserver(() => {
      const lit = line.querySelector('[aria-current="page"]');
      if (lit) {
        line.scrollLeft +=
          lit.getBoundingClientRect().left - line.getBoundingClientRect().left - EDGE;
      }
    });
    watch.observe(line);
    for (const link of line.querySelectorAll("a")) {
      watch.observe(link);
    }
    return () => {
      watch.disconnect();
    };
  }, [path]);
  return <span ref={mark} className="sr" aria-hidden="true" />;
}
