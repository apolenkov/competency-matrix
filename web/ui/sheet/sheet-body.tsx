"use client";

import { type JSX, type ReactNode, useState } from "react";

import { ConfirmLine } from "../shell/confirm-line.tsx";
import {
  bulkScopeOf,
  type Filters,
  isAnswered,
  isRoleSent,
  roleProgress,
  shownRows,
  skillWord,
  topicId,
  topicKey,
  topicNote,
  type TopicSection,
} from "./model.ts";
import { SkillRow } from "./skill-row.tsx";
import type { SheetState } from "./use-sheet.ts";

type HeadScope = "sheet" | "topic";

interface AxisProperties {
  readonly state: SheetState;
  readonly scope: HeadScope;
  readonly name: string | null;
}

const GROUP_TRIGGER = "Оценить группу";
const TOPIC_TRIGGER = "Оценить тему";

function triggerOf(scope: HeadScope): string {
  return scope === "sheet" ? GROUP_TRIGGER : TOPIC_TRIGGER;
}

function hasQuestion({ state, scope, name }: AxisProperties): boolean {
  return state.pending?.action.scope === scope && state.pending.action.name === name;
}

function RefusalQuestion({ state }: AxisProperties): JSX.Element | null {
  const { pending } = state;
  if (pending === null) return null;
  const { changed, total, action } = pending;
  const place = action.name ?? "Весь лист";
  const verb = PLURAL.select(changed) === "one" ? "Изменится" : "Изменятся";
  return (
    <ConfirmLine
      question={`${place}: поставить «Не могу оценить» всем? ${verb} ${String(changed)} из ${String(total)}.`}
      confirmLabel="Продолжить"
      isBusy={false}
      onConfirm={state.confirmBulk}
      onCancel={state.cancelBulk}
    />
  );
}

/**
A folded row counts. A filtered row does not.
*/
function hiddenIn({ state, scope, name }: AxisProperties, count: number): number {
  const left = state.items
    .filter((item) => (scope === "sheet" ? !item.isOptional : item.topic === name))
    .filter((item) => !item.sent).length;
  return Math.max(0, left - count);
}

/**
Both filter boxes can stand checked together, so every checked one is named here.
*/
function filterNames(view: Filters): string[] {
  const names: string[] = [];
  if (view.onlyEmpty) names.push("Только пустые");
  if (view.onlyMain) names.push("Только главные");
  return names;
}

interface ScopeNoteProperties extends AxisProperties {
  readonly count: number;
}

/**
The note beside the button names the exact count the press changes, the reach of every filter
that is on and the rows the filters hide.
*/
function ScopeNote(properties: ScopeNoteProperties): JSX.Element {
  const { state, scope, count } = properties;
  const parts = filterNames(state.view);
  parts.push(`${String(count)} ${skillWord(count)}${scope === "sheet" ? " роли" : ""}`);
  const hidden = hiddenIn(properties, count);
  if (hidden > 0) parts.push(`вне фильтра ${String(hidden)}, их не меняем`);
  return <span className="topic-scope sub small">{parts.join(" · ")}</span>;
}

/**
The head's button opens the dialog where one mark is chosen for all the skills below it.
*/
function FillButton({ state, scope, name }: AxisProperties): JSX.Element {
  const trigger = triggerOf(scope);
  return (
    <button
      type="button"
      className="mass"
      aria-haspopup="dialog"
      aria-label={`${trigger}: ${scope === "sheet" ? "навыки роли" : String(name)}`}
      onClick={(event) => {
        state.tips.close();
        state.openPop({ kind: "mass", scope, name, value: null, anchor: event.currentTarget });
      }}
    >
      {trigger}
    </button>
  );
}

/**
The axis of a head: the mass button and the note beside it. The count already follows the
filters; a folded head keeps both, only the skill rows stand hidden.
*/
function Axis(properties: AxisProperties): JSX.Element | null {
  const { state, scope, name } = properties;
  const count = state.countIn(scope, name);
  if (count === 0) return null;
  return (
    <>
      <FillButton {...properties} />
      <ScopeNote {...properties} count={count} />
      {hasQuestion(properties) && <RefusalQuestion {...properties} />}
    </>
  );
}

/**
The lead's mass refusal: the reason is asked once in the popover and then stands on every skill
of the head.
*/
function CannotButton({ state, scope, name }: AxisProperties): JSX.Element | null {
  if (!state.isLead || state.countIn(scope, name) === 0) return null;
  return (
    <button
      type="button"
      className="no"
      aria-haspopup="dialog"
      onClick={(event) => {
        state.openPop({ kind: "cannot", scope, name, anchor: event.currentTarget });
      }}
    >
      Не могу оценить
    </button>
  );
}

interface HeadNameProperties extends AxisProperties {
  readonly keyName: string;
  readonly title: ReactNode;
  readonly note: string;
}

/**
The left cell of a head row: the fold, the name, the count of the section, and the lead's refusal.
*/
function HeadName({ state, keyName, title, note, scope, name }: HeadNameProperties): JSX.Element {
  const isClosed = state.isClosed(keyName);
  return (
    <p className="nm">
      <button
        type="button"
        className="fold"
        aria-expanded={!isClosed}
        aria-label={`${isClosed ? "Развернуть: " : "Свернуть: "}${String(name)}`}
        onClick={() => {
          state.toggleKey(keyName);
        }}
      >
        <span aria-hidden="true">{isClosed ? "▸" : "▾"}</span>
      </button>
      {title}
      {note !== "" && <span className="sub small">{note}</span>}
      <CannotButton state={state} scope={scope} name={name} />
    </p>
  );
}

const ANSWERS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "ответ", few: "ответа" };
const PLURAL = new Intl.PluralRules("ru");

interface Clear {
  readonly count: number;
  readonly isAsking: boolean;
  readonly setAsking: (isAsking: boolean) => void;
}

function useClear(state: SheetState): Clear {
  const [isAsking, setAsking] = useState(false);
  const count = shownRows(state.topics).filter(
    (item) => !item.sent && (isAnswered(item) || item.cannotRate),
  ).length;
  // An undo may take the last answer away under the open question: it must not come back by itself.
  if (isAsking && count === 0) setAsking(false);
  return { count, isAsking, setAsking };
}

function ClearButton({ count, setAsking }: Clear): JSX.Element {
  return (
    <button
      type="button"
      className="link"
      disabled={count === 0}
      style={count === 0 ? { visibility: "hidden" } : undefined}
      onClick={() => {
        setAsking(true);
      }}
    >
      Очистить всё
    </button>
  );
}

/**
The question lies over the whole row of the mass buttons and keeps its height.
*/
function ClearQuestion({
  state,
  clear,
}: {
  readonly state: SheetState;
  readonly clear: Clear;
}): JSX.Element {
  const { count, setAsking } = clear;
  const word = ANSWERS[PLURAL.select(count)] ?? "ответов";
  return (
    <ConfirmLine
      question={`Очистить ${String(count)} ${word}?`}
      confirmLabel="Очистить"
      isBusy={false}
      onConfirm={() => {
        setAsking(false);
        state.clearAll();
      }}
      onCancel={() => {
        setAsking(false);
      }}
    />
  );
}

function AllRow({ state }: { readonly state: SheetState }): JSX.Element {
  const clear = useClear(state);
  return (
    <div className={clear.isAsking ? "row all clearing" : "row all"}>
      <div className="nm">
        <ClearButton {...clear} />
        <CannotButton state={state} scope="sheet" name={null} />
      </div>
      <Axis state={state} scope="sheet" name={null} />
      {clear.isAsking && <ClearQuestion state={state} clear={clear} />}
    </div>
  );
}

interface TopicProperties {
  readonly state: SheetState;
  readonly topic: TopicSection;
}

function TopicName({ state, topic }: TopicProperties): JSX.Element {
  return (
    <button
      type="button"
      className="nr"
      aria-haspopup="dialog"
      onClick={(event) => {
        state.openPop({ kind: "topic", name: topic.name, anchor: event.currentTarget });
      }}
    >
      {topic.name}
    </button>
  );
}

function TopicRow({ state, topic }: TopicProperties): JSX.Element {
  const { empty, hidden } = bulkScopeOf(state.items, topic);
  const counts = `Пустых для оценки: ${String(empty)}. Пустых вне фильтра: ${String(hidden)}.`;
  return (
    <div className="row hd" role="group" aria-label={`Тема «${topic.name}». ${counts}`}>
      <HeadName
        state={state}
        keyName={topicKey(topic.name)}
        title={<TopicName state={state} topic={topic} />}
        note={topicNote(topic)}
        scope="topic"
        name={topic.name}
      />
      <Axis state={state} scope="topic" name={topic.name} />
    </div>
  );
}

function TopicBlock({ state, topic }: TopicProperties): JSX.Element {
  const { name, rows } = topic;
  return (
    <section id={topicId(name)} data-topic={name}>
      <TopicRow state={state} topic={topic} />
      {!state.isClosed(topicKey(name)) &&
        rows.map((row) => <SkillRow key={row.id} item={row} state={state} />)}
    </section>
  );
}

/**
The canvas: the sheet axis on top, then the topics in the accepted order, each with its own axis
and fold. A folded head keeps its row on the canvas — its axis works over the whole head
and one press opens it back; only the skill rows hide.
*/
export function SheetBody({ state }: { readonly state: SheetState }): JSX.Element {
  const { sent } = roleProgress(state.items);
  return (
    <div className="sheet card">
      {sent > 0 && !isRoleSent(state.items) && (
        <p className="sub small sent-note">
          Отправлено: {sent} {skillWord(sent)}. Отправленные оценки закрыты.
        </p>
      )}
      {state.countIn("sheet", null) > 0 && <AllRow state={state} />}
      {state.topics.map((topic) => (
        <TopicBlock key={topic.name} state={state} topic={topic} />
      ))}
      {state.topics.length === 0 && (
        <p className="sub empty-note">Пусто: все навыки здесь уже отмечены.</p>
      )}
    </div>
  );
}
