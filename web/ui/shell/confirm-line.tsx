import "./shell.css";

import {
  type JSX,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
} from "react";

import type { Ask } from "./ask.ts";

export interface ConfirmLineProperties extends Ask {
  readonly confirmLabel: string;
  /**
  The deed is the main button of the question and stands in red unless another class is named.
  */
  readonly confirmClass?: string;
  /**
  The words of the way back, when "cancel" would not say where it leads.
  */
  readonly cancelLabel?: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly isBusy: boolean;
  /**
  A choice to make before confirming, such as a replacement.
  */
  readonly children?: ReactNode;
}

/**
The button that asked. When it stood in a window that has closed by now, the first button still seen in the place
of the question takes its part.
*/
function openerOf(box: HTMLElement | null): () => HTMLElement | null {
  const asked = document.activeElement;
  if (asked instanceof HTMLElement && asked !== document.body) return () => asked;
  const place = box?.closest(".ask-place");
  return () =>
    [...(place?.querySelectorAll("button") ?? [])].find((it) => it.checkVisibility()) ?? null;
}

/**
The question takes the focus to its way back, so a stray Enter does nothing, and gives it to the
button that asked once it is answered.
*/
function useFocus(): RefObject<HTMLDivElement | null> {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = openerOf(box.current);
    const cancel = box.current?.querySelector<HTMLButtonElement>(":scope .cfm-acts button");
    cancel?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: "nearest" });
    return () => {
      // The focus has gone with the question, unless the person has already moved it elsewhere.
      if (document.activeElement === document.body) opener()?.focus({ preventScroll: true });
    };
  }, []);
  return box;
}

const ASKED = "question-asked";

/**
A question leaves by Escape and when another one is asked: only one stands open at a time. The word about the
new question goes out before it listens itself. The listener stays through every redraw: the screen may redraw
the old question in the very moment the new one speaks.
*/
function useLeaving(isBusy: boolean, onCancel: () => void): void {
  const leave = useEffectEvent((event: Event): void => {
    if (isBusy || (event instanceof KeyboardEvent && event.key !== "Escape")) return;
    onCancel();
  });
  useEffect(() => {
    globalThis.dispatchEvent(new Event(ASKED));
    const listen = (event: Event): void => {
      leave(event);
    };
    globalThis.addEventListener("keydown", listen);
    globalThis.addEventListener(ASKED, listen);
    return () => {
      globalThis.removeEventListener("keydown", listen);
      globalThis.removeEventListener(ASKED, listen);
    };
  }, []);
}

type AnswerProperties = Pick<
  ConfirmLineProperties,
  "confirmLabel" | "confirmClass" | "cancelLabel" | "isBusy" | "onConfirm" | "onCancel"
>;

/**
The way back stands first. The deed may lie under the button that has just asked: the second press
of a double click is no answer.
*/
function Answers(properties: AnswerProperties): JSX.Element {
  const { confirmLabel, confirmClass = "btn p", isBusy, onConfirm, onCancel } = properties;
  const { cancelLabel = "Отмена" } = properties;
  return (
    <div className="cfm-acts">
      <button type="button" className="btn" disabled={isBusy} onClick={onCancel}>
        {cancelLabel}
      </button>
      <button
        type="button"
        className={confirmClass}
        disabled={isBusy}
        onClick={({ detail }) => {
          if (detail < 2) onConfirm();
        }}
      >
        {confirmLabel}
      </button>
    </div>
  );
}

/**
The one question of the app: what is asked, what will happen, then the way back and the deed side by
side. Inside an `ask-place` it takes the place of what it asks about, so nothing around it moves.
*/
export function ConfirmLine(properties: ConfirmLineProperties): JSX.Element {
  const { question, note = "", isBusy, onCancel, children } = properties;
  const box = useFocus();
  const noteId = useId();
  useLeaving(isBusy, onCancel);
  return (
    <div ref={box} className="cfm" role="group" aria-label={question} aria-describedby={noteId}>
      <p className="cfm-text">
        <b>{question}</b>
        <span id={noteId}>{note}</span>
      </p>
      {children}
      <Answers {...properties} />
    </div>
  );
}

interface DeleteProperties {
  readonly ask: Ask;
  readonly isBusy: boolean;
  readonly drop: () => Promise<unknown>;
  readonly onCancel: () => void;
}

/**
The question before a delete.
*/
export function DeleteConfirm({ ask, isBusy, drop, onCancel }: DeleteProperties): JSX.Element {
  return (
    <ConfirmLine
      {...ask}
      confirmLabel="Удалить"
      isBusy={isBusy}
      onConfirm={() => {
        void drop();
      }}
      onCancel={onCancel}
    />
  );
}
