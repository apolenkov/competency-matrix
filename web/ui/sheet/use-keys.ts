"use client";

import { useEffect, useEffectEvent } from "react";

import { type Rating } from "../../contract/sheet.ts";
import { type Item, rowAfter, rowBefore } from "./model.ts";

const TYPING = "textarea, select, input:not([type=radio])";
const CLICKABLE = `${TYPING}, button, a`;
const RATING_BUTTON = '.sk1 button[role="radio"]';
const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1, Enter: 1 };
const DIGIT = /^(?:Digit|Numpad)([0-3])$/u;
const VALUE_KEY = /^(?:Digit|Numpad)[0-3]$/u;

export function rowId(skillId: string): string {
  return `row-${skillId}`;
}

/**
Focuses a value button of the row and brings the row into view, so the next digit lands where the
eye was sent. Only keys call this: a mouse never scrolls the canvas. The answered button is the
one to light, and before any the first the person may still press.
*/
export function revealRow(skillId: string): void {
  const row = document.querySelector<HTMLElement>(`#${CSS.escape(rowId(skillId))}`);
  if (row === null) return;
  if (!row.contains(document.activeElement)) {
    const keys = [...row.querySelectorAll<HTMLButtonElement>(".k")];
    const picked = keys.find((key) => key.getAttribute("aria-checked") === "true") ?? keys[0];
    picked?.focus({ preventScroll: true });
  }
  showRow(row);
}

// Keep the skill and its controls together between the fixed parts of the sheet.
export function showRow(row: Element): void {
  const head = document.querySelector(".shead")?.getBoundingClientRect().bottom ?? 0;
  const all = document.querySelector(".row.all");
  const top =
    all !== null && getComputedStyle(all).position === "sticky"
      ? Math.max(head, all.getBoundingClientRect().bottom)
      : head;
  const bottom = document.querySelector(".sfoot")?.getBoundingClientRect().top ?? innerHeight;
  const box = row.getBoundingClientRect();
  if (box.top >= top && box.bottom <= bottom) return;
  const offset = Math.max(0, (bottom - top - box.height) / 2);
  window.scrollBy({ top: box.top - top - offset, behavior: "instant" });
}

function isAt(event: KeyboardEvent, selector: string): boolean {
  return event.target instanceof Element && event.target.matches(selector);
}

function digitOf(event: KeyboardEvent): number | undefined {
  const found = DIGIT.exec(event.code);
  return found === null ? undefined : Number(found[1]);
}

export interface KeyTargets {
  readonly isCovered: boolean;
  readonly rows: readonly Item[];
  readonly currentId: string | undefined;
  /**
  Rows whose topic head stands open: a digit never rates a skill the person cannot see.
  */
  readonly visible: ReadonlySet<string>;
  readonly rate: (item: Item, value: Rating) => void;
  readonly focusRow: (skillId: string) => void;
  /**
  Shift with a digit puts the value on the whole topic of the current row at once.
  */
  readonly bulkTopic: (topic: string, value: Rating) => void;
  /**
  Ctrl or Cmd with Z takes the whole last action back.
  */
  readonly undo: () => void;
}

/**
Moves the current row one step over the whole canvas, past topic borders.
*/
function stepOn(event: KeyboardEvent, targets: KeyTargets, step: number): void {
  if (isAt(event, CLICKABLE) && !isAt(event, RATING_BUTTON)) return;
  const { rows, currentId, focusRow } = targets;
  const next = step > 0 ? rowAfter(rows, currentId) : rowBefore(rows, currentId);
  // Enter must not click a focused value at the end. Elsewhere allow native scrolling.
  if (next !== undefined || isAt(event, RATING_BUTTON)) event.preventDefault();
  if (next === undefined) return;
  focusRow(next);
  revealRow(next);
}

/**
A digit marks the current row and the current row becomes the next one. A row hidden behind a
closed topic head is left alone: keys rate only what the person can see.
*/
function rateOn(event: KeyboardEvent, targets: KeyTargets): void {
  if (isAt(event, TYPING)) return;
  const value = digitOf(event);
  if (value === undefined) return;
  event.preventDefault();
  const { rows, currentId, visible, rate, focusRow, bulkTopic } = targets;
  const at = rows.findIndex((row) => row.id === currentId);
  const row = rows[at];
  if (row === undefined || row.sent || !visible.has(row.id)) return;
  if (event.shiftKey) {
    bulkTopic(row.topic, value as Rating);
    return;
  }
  rate(row, value as Rating);
  const next = rows[at + 1];
  if (next === undefined) return;
  focusRow(next.id);
  revealRow(next.id);
}

/**
Left and right walk the value buttons of the row the focus stands in.
*/
function stepInside(event: KeyboardEvent): void {
  const at = event.target;
  if (!(at instanceof HTMLButtonElement) || !at.matches(RATING_BUTTON)) return;
  const row = at.closest(".sk1");
  if (row === null) return;
  const marks = [...row.querySelectorAll<HTMLElement>(".k")];
  event.preventDefault();
  const next = marks[marks.indexOf(at) + (event.key === "ArrowRight" ? 1 : -1)];
  next?.focus();
}

/**
Keys 0–3 rate and move on, Shift with them rate the whole topic, arrows walk the rows,
Enter goes to the next skill, Ctrl or Cmd with Z cancels the last action.
*/
function keysMain(event: KeyboardEvent, targets: KeyTargets): void {
  if (isUndoKey(event, targets) || isModifierHeld(event) || isShiftNotValue(event)) return;
  walkOrRate(event, targets);
}

function isModifierHeld(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented;
}

function isShiftNotValue(event: KeyboardEvent): boolean {
  return event.shiftKey && !VALUE_KEY.test(event.code);
}

function isUndoKey(event: KeyboardEvent, targets: KeyTargets): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.code !== "KeyZ") return false;
  if (isAt(event, TYPING)) return false;
  event.preventDefault();
  targets.undo();
  return true;
}

function walkOrRate(event: KeyboardEvent, targets: KeyTargets): void {
  const step = STEPS[event.key];
  if (step !== undefined) stepOn(event, targets, step);
  else if (event.key === "ArrowLeft" || event.key === "ArrowRight") stepInside(event);
  else rateOn(event, targets);
}

export function useKeys(targets: KeyTargets): void {
  const onKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (!targets.isCovered) keysMain(event, targets);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent): void => {
      onKeyDown(event);
    };
    globalThis.addEventListener("keydown", listen);
    return () => {
      globalThis.removeEventListener("keydown", listen);
    };
  }, []);
}
