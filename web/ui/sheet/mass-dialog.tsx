import "./mass-dialog.css";

import { type JSX, type RefObject, useEffect, useId, useRef, useState } from "react";

import { type Rating, RATINGS } from "../../contract/sheet.ts";
import { LEVEL_NAMES, skillWord } from "./model.ts";
import type { SheetPop, SheetState } from "./use-sheet.ts";

type MassPop = Extract<SheetPop, { kind: "mass" }>;

interface MassDialogProperties {
  readonly state: SheetState;
  readonly pop: MassPop;
}

const PLURAL = new Intl.PluralRules("ru");

const ANSWER_WORDS: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: "ответ",
  few: "ответа",
};

function answerWord(count: number): string {
  return ANSWER_WORDS[PLURAL.select(count)] ?? "ответов";
}

function levelName(value: Rating): string {
  return `${String(value)} · ${LEVEL_NAMES[value]}`;
}

/**
The head says what its press covers: the sheet asks about the role as a group, a topic by name.
*/
function titleOf(pop: MassPop): string {
  return pop.scope === "topic" && pop.name !== null
    ? `Оценить тему „${pop.name}“`
    : "Оценить группу";
}

/**
What the count under the head really holds: the skills the role asks for, or every skill of the
topic that passes the current filters, including folded rows.
*/
function scopeNote(scope: MassPop["scope"]): string {
  return scope === "topic"
    ? "Только навыки темы, попавшие под фильтр. Свёрнутые строки тоже учитываются."
    : "Только навыки роли, попавшие под фильтр. Свёрнутые строки тоже учитываются.";
}

function warningOf({ state, pop }: MassDialogProperties, value: Rating | null): string {
  if (value === null) return "Выберите оценку.";
  const replaced = state.replacedBy(pop.scope, pop.name, value);
  const note =
    replaced === 0
      ? "Другие оценки не заменятся."
      : `Будет заменено ${String(replaced)} ${answerWord(replaced)}.`;
  return value === 0 ? `${note} «Не знаю» — это такая же оценка, как и остальные.` : note;
}

/**
The page behind an open modal takes no focus, so the button gets it back once the window has gone.
*/
function useModal(anchor: HTMLElement): RefObject<HTMLDialogElement | null> {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
    box.current
      ?.querySelector<HTMLInputElement>("input:checked, input")
      ?.focus({ preventScroll: true });
    return () => {
      anchor.focus({ preventScroll: true });
    };
  }, [anchor]);
  return box;
}

interface LevelsProperties {
  readonly value: Rating | null;
  readonly onChoose: (value: Rating) => void;
}

function Levels({ value, onChoose }: LevelsProperties): JSX.Element {
  const group = useId();
  return (
    <fieldset className="mass-levels">
      <legend className="sr">Оценка для всех</legend>
      {RATINGS.map((level) => (
        <label key={level}>
          <input
            type="radio"
            name={group}
            checked={value === level}
            onChange={() => {
              onChoose(level);
            }}
          />
          {levelName(level)}
        </label>
      ))}
    </fieldset>
  );
}

/**
On a phone the head has no room for the lead's mass refusal: the way to it stands here.
*/
function RefuseLink({ state, pop }: MassDialogProperties): JSX.Element | null {
  if (!state.isLead) return null;
  const { scope, name, anchor } = pop;
  return (
    <button
      type="button"
      className="link mass-refuse"
      onClick={() => {
        state.openPop({ kind: "cannot", scope, name, anchor });
      }}
    >
      Не могу оценить
    </button>
  );
}

interface FormProperties extends MassDialogProperties {
  readonly title: string;
  readonly close: () => void;
}

function MassActions(properties: FormProperties & { readonly value: Rating | null }): JSX.Element {
  const { state, pop, close, value } = properties;
  return (
    <div className="mass-footer">
      <p className="mass-warning" role="status">
        {warningOf(properties, value)}
      </p>
      <div className="mass-acts">
        <RefuseLink state={state} pop={pop} />
        <button type="button" className="btn" onClick={close}>
          Отмена
        </button>
        <button
          type="button"
          className="btn p"
          disabled={value === null}
          onClick={() => {
            if (value !== null) state.bulk(pop.scope, pop.name, value);
            close();
          }}
        >
          Применить
        </button>
      </div>
    </div>
  );
}

/**
The mark waits in local state alone: cancel, including after zero, reaches no operation.
*/
function MassForm(properties: FormProperties): JSX.Element {
  const { state, pop, title } = properties;
  const [value, setValue] = useState(pop.value);
  const count = state.countIn(pop.scope, pop.name);
  return (
    <>
      <div className="mass-content">
        <h2 id={title}>{titleOf(pop)}</h2>
        <p className="sub">
          Одна оценка сразу на {count} {skillWord(count)}. {scopeNote(pop.scope)}
        </p>
        <Levels value={value} onChoose={setValue} />
      </div>
      <MassActions {...properties} value={value} />
    </>
  );
}

/**
One mark for every skill of a topic or of the sheet: the head names the scope, the body shows the
exact count, what it covers and how many answers will be replaced, and only the confirmation applies it.
*/
export function MassDialog({ state, pop }: MassDialogProperties): JSX.Element {
  const box = useModal(pop.anchor);
  const title = useId();
  return (
    <dialog
      ref={box}
      className="mass-dialog"
      aria-labelledby={title}
      onCancel={state.closePop}
      onClick={(event) => {
        if (event.target === event.currentTarget) state.closePop();
      }}
    >
      <div className="mass-body">
        <MassForm state={state} pop={pop} title={title} close={state.closePop} />
      </div>
    </dialog>
  );
}
