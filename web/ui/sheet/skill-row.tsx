"use client";

import { type JSX, useLayoutEffect } from "react";

import { type Rating, RATINGS } from "../../contract/sheet.ts";
import { isAnswered, type Item, LEVEL_NAMES, LEVEL_SHORT } from "./model.ts";
import { SkillDetails } from "./popovers.tsx";
import { rowId, showRow } from "./use-keys.ts";
import type { SheetState } from "./use-sheet.ts";
import { tipEvents } from "./use-tips.ts";

export interface SkillRowProperties {
  readonly item: Item;
  readonly state: SheetState;
}

function shortName({ name }: Item): string {
  return name.replace(/^[^·]+ · /u, "");
}

interface ValueProperties {
  readonly item: Item;
  readonly state: SheetState;
  readonly value: Rating;
}

// Tab can land behind the sticky headings or footer. Leave visible rows and clicks alone.
function showKeyboardFocus(key: HTMLButtonElement): void {
  if (!key.matches(":focus-visible")) return;
  const row = key.closest(".sk1");
  if (row !== null) showRow(row);
}

/**
One step of the single axis: the value button of a skill. It is a radio in the skill's group and
shows its meaning on hover without ever moving the row.
*/
function Value({ item, state, value }: ValueProperties): JSX.Element {
  const tip = tipEvents(state.tips, value, `value-${item.id}-${String(value)}`);
  const isOn = item.value === value && !item.cannotRate;
  return (
    <button
      type="button"
      className={`k v${String(value)}`}
      role="radio"
      aria-checked={isOn}
      aria-label={`${shortName(item)}: ${LEVEL_SHORT[value]}`}
      onFocus={(event) => {
        state.focusRow(item.id);
        showKeyboardFocus(event.currentTarget);
      }}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        state.tips.close();
        state.rate(item, value);
      }}
      {...tip}
    >
      {LEVEL_SHORT[value]}
    </button>
  );
}

interface NameProperties {
  readonly item: Item;
  readonly state: SheetState;
}

function toggleDetails(
  { item, state }: NameProperties,
  isExpanded: boolean,
  anchor: HTMLButtonElement,
): void {
  state.tips.close();
  if (isExpanded) {
    state.closePop();
    return;
  }

  state.openPop({ kind: "skill", id: item.id, anchor, top: anchor.getBoundingClientRect().top });
}

/**
A sent answer is one mark in words: there is nothing left to choose from.
*/
function SentMark({ item }: { readonly item: Item }): JSX.Element | null {
  const refusal = item.cannotRate ? "Не могу оценить" : null;
  const mark = item.value === null ? refusal : `${String(item.value)} · ${LEVEL_NAMES[item.value]}`;
  const tone = item.value === null ? "" : ` v${String(item.value)}`;
  return mark === null ? null : <span className={`sent-mark${tone}`}>{mark}</span>;
}

/**
The left cell: the name that opens the details, and the word of a refusal still being written.
*/
function NameCell({ item, state }: NameProperties): JSX.Element {
  const isExpanded = state.pop?.kind === "skill" && state.pop.id === item.id;
  const id = `hint-${item.id}`;
  return (
    <div className="nm">
      <button
        type="button"
        className="nr"
        id={`name-${item.id}`}
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? `details-${item.id}` : undefined}
        {...tipEvents(state.tips, item, id)}
        onFocus={(event) => {
          state.focusRow(item.id);
          showKeyboardFocus(event.currentTarget);
          const anchor = event.currentTarget;
          if (anchor.matches(":focus-visible")) state.tips.show({ anchor, content: item, id });
        }}
        onClick={(event) => {
          toggleDetails({ item, state }, isExpanded, event.currentTarget);
        }}
      >
        {shortName(item)}
      </button>
      {item.cannotRate && !item.sent && <span className="sub small">не могу оценить</span>}
    </div>
  );
}

/**
The axis of four values, or the one mark that stands there after the sending.
*/
function Marks({ item, state }: NameProperties): JSX.Element {
  if (item.sent) return <SentMark item={item} />;
  return (
    <>
      {RATINGS.map((value) => (
        <Value key={value} item={item} state={state} value={value} />
      ))}
    </>
  );
}

function lookOf(item: Item): { readonly className: string; readonly role: string } {
  const need = item.isOptional === true ? "row sk1 opt" : "row sk1";
  const className = isAnswered(item) ? `${need} done` : need;
  return item.sent
    ? { className: `${className} sent`, role: "group" }
    : { className, role: "radiogroup" };
}

/**
One skill: its short name opens the details (description, note and possible refusal),
and its marks stand beside. The height of a row never depends on which one is current.
*/
export function SkillRow({ item, state }: SkillRowProperties): JSX.Element {
  const skill = state.pop?.kind === "skill" && state.pop.id === item.id ? state.pop : null;
  useLayoutEffect(() => {
    if (skill === null) return;
    const shift = skill.anchor.getBoundingClientRect().top - skill.top;
    if (shift !== 0) globalThis.scrollBy({ top: shift, behavior: "instant" });
  }, [skill]);
  return (
    <>
      <div id={rowId(item.id)} {...lookOf(item)} aria-labelledby={`name-${item.id}`}>
        <NameCell item={item} state={state} />
        <Marks item={item} state={state} />
      </div>
      {skill !== null && <SkillDetails item={item} state={state} />}
    </>
  );
}
