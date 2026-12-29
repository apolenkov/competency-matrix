"use client";

import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";

import type { Rating } from "../../contract/sheet.ts";
import type { Item } from "./model.ts";

const SHOW_MS = 275;
const LEAVE_MS = 180;

interface Hint {
  readonly anchor: HTMLElement;
  readonly content: Rating | Item;
  readonly id: string;
}

export interface Tips {
  readonly current: Hint | null;
  readonly show: (hint: Hint) => void;
  readonly leave: () => void;
  readonly keep: () => void;
  readonly close: () => void;
}

function useDismiss(close: () => void, keep: () => void): void {
  useEffect(() => {
    const cancel = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };
    globalThis.addEventListener("keydown", cancel);
    return () => {
      keep();
      globalThis.removeEventListener("keydown", cancel);
    };
  }, [close, keep]);
}

export function useTips(): Tips {
  const [current, setCurrent] = useState<Hint | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const keep = useCallback((): void => {
    clearTimeout(timer.current);
  }, []);
  const close = useCallback((): void => {
    keep();
    setCurrent(null);
  }, [keep]);
  useDismiss(close, keep);
  return {
    current,
    keep,
    close,
    show: (hint) => {
      keep();
      setCurrent(null);
      timer.current = setTimeout(() => {
        if (hint.anchor.isConnected) setCurrent(hint);
      }, SHOW_MS);
    },
    leave: () => {
      keep();
      timer.current = setTimeout(close, LEAVE_MS);
    },
  };
}

interface TipEvents {
  readonly onPointerEnter: (event: PointerEvent<HTMLButtonElement>) => void;
  readonly onPointerLeave: () => void;
  readonly onBlur: () => void;
  readonly "aria-describedby": string | undefined;
}

export function tipEvents(tips: Tips, content: Rating | Item, id: string): TipEvents {
  return {
    onPointerEnter: (event) => {
      if (event.pointerType === "mouse") tips.show({ anchor: event.currentTarget, content, id });
    },
    onPointerLeave: tips.leave,
    onBlur: tips.close,
    "aria-describedby": tips.current?.id === id ? id : undefined,
  };
}
