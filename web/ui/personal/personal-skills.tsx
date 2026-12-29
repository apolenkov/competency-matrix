"use client";

import "../sheet/sheet.css";

import { type JSX, useEffect, useReducer, useRef, useState } from "react";

import type { OwnSkillActions, PersonalDraft, PersonalSkill } from "../../contract/personal.ts";
import { NameField } from "../admin/team-fields.tsx";
import { AskLine } from "../shell/ask-line.tsx";
import { FormFoot, OwnAxis, SkillWords, useRequest } from "./controls.tsx";
import {
  afterStep,
  BLANK,
  isFormAlone,
  NEW_SKILL,
  type OwnBlock,
  type OwnStep,
  QUIET,
  refusalWords,
  SAVE_ANEW,
  tidied,
} from "./model.ts";

/**
The block as its rows and forms see it, with what is being written in the open form.
*/
interface OwnWork extends OwnBlock {
  readonly draft: PersonalDraft;
  readonly isRunning: boolean;
  readonly refusal: string;
  /**
  The form sent last; null after any other deed.
  */
  readonly sent: string | null;
  readonly change: (part: Partial<PersonalDraft>) => void;
  readonly open: (form: string, initial: PersonalDraft) => void;
  readonly close: () => void;
  readonly save: (id: string, ready: PersonalDraft) => void;
  readonly remove: (skill: PersonalSkill) => void;
  readonly restore: (id: string) => void;
}

function useDraft() {
  const [draft, begin] = useState(BLANK);
  const change = (part: Partial<PersonalDraft>): void => {
    begin((before) => ({ ...before, ...part }));
  };
  return { draft, change, begin };
}

function useSending(step: (next: OwnStep) => void) {
  const { didSend, ...request } = useRequest();
  const [sent, setSent] = useState<string | null>(null);
  const send = async (
    work: () => Promise<void>,
    next: OwnStep,
    form: string | null = null,
  ): Promise<void> => {
    setSent(form);
    if (await didSend(work)) step(next);
  };
  return { ...request, sent, send };
}

/**
Each deed goes to the server first; the block takes its step only when the server has accepted it.
The draft lives here and not in the form: the sending of the sheet changes the screen around the block.
*/
export function useOwnBlock({ add, edit, remove, restore }: OwnSkillActions): OwnWork {
  const [block, step] = useReducer(afterStep, QUIET);
  const { begin, ...writing } = useDraft();
  const { send, forget, ...request } = useSending(step);
  return {
    ...block,
    ...writing,
    ...request,
    open: (form, initial) => {
      forget();
      begin(initial);
      step({ kind: "open", form });
    },
    close: () => {
      forget();
      step({ kind: "close" });
    },
    save: (id, ready) => {
      const work = () => (id === NEW_SKILL ? add(ready) : edit(id, ready));
      void send(work, { kind: "close" }, id);
    },
    remove: (skill) => {
      void send(() => remove(skill.id), { kind: "removed", skill });
    },
    restore: (id) => {
      void send(() => restore(id), { kind: "restored", id });
    },
  };
}

interface BlockProperties {
  readonly own: OwnWork;
}

export interface PersonalSkillsProperties extends BlockProperties {
  readonly skills: readonly PersonalSkill[];
}

interface FieldsProperties {
  readonly draft: PersonalDraft;
  readonly onChange: (part: Partial<PersonalDraft>) => void;
}

function SkillFields({ draft, onChange }: FieldsProperties): JSX.Element {
  return (
    <>
      <NameField
        title="Название"
        name={draft.name}
        isBusy={false}
        onName={(name) => {
          onChange({ name });
        }}
      />
      <NameField
        title="Пояснение"
        name={draft.about}
        isBusy={false}
        onName={(about) => {
          onChange({ about });
        }}
      />
    </>
  );
}

function MarkLine({ draft, onChange }: FieldsProperties): JSX.Element {
  const title = "Моя оценка";
  return (
    <div className="row">
      <span className="nm">{title}</span>
      <OwnAxis
        label={title}
        value={draft.value}
        onPick={(value) => {
          onChange({ value });
        }}
      />
    </div>
  );
}

interface FormProperties extends BlockProperties {
  readonly id: string;
}

/**
The refusal beside the buttons it speaks about. A form that has left its row is out of sight above the others.
*/
function FormRefusal({ own }: BlockProperties): JSX.Element {
  const place = useRef<HTMLDivElement>(null);
  const text = own.sent === null ? "" : own.refusal;
  useEffect(() => {
    if (text === SAVE_ANEW) place.current?.scrollIntoView({ block: "center" });
  }, [text]);
  return (
    <div ref={place} className="personal-told">
      <AskLine text={text} className="personal-refusal" />
    </div>
  );
}

function SkillForm({ own, id }: FormProperties): JSX.Element {
  const { draft, change } = own;
  const ready = tidied(draft);
  return (
    <form
      className="personal-edit"
      onSubmit={(event) => {
        event.preventDefault();
        own.save(id, ready);
      }}
    >
      <SkillFields draft={draft} onChange={change} />
      <MarkLine draft={draft} onChange={change} />
      <FormRefusal own={own} />
      <FormFoot
        deed="Сохранить"
        isReady={ready.name !== ""}
        lack={ready.name === "" ? "Введите название навыка" : ""}
        onCancel={own.close}
      />
    </form>
  );
}

interface SkillProperties extends BlockProperties {
  readonly skill: PersonalSkill;
}

function SkillLinks({ own, skill }: SkillProperties): JSX.Element {
  const isLocked = own.form !== null;
  return (
    <div className="personal-links">
      <button
        type="button"
        className="link"
        disabled={isLocked}
        onClick={() => {
          own.open(skill.id, skill);
        }}
      >
        Изменить
      </button>
      <button
        type="button"
        className="link"
        disabled={isLocked}
        onClick={() => {
          own.remove(skill);
        }}
      >
        Удалить
      </button>
    </div>
  );
}

/**
A row like the rows of the sheet, or the form in its place. A new mark is saved at once.
*/
function OwnSkill({ own, skill }: SkillProperties): JSX.Element {
  const { id, name, value } = skill;
  if (own.form === id) return <SkillForm own={own} id={id} />;
  return (
    <div className="row">
      <div className="nm">
        <SkillWords of={skill}>
          <SkillLinks own={own} skill={skill} />
        </SkillWords>
      </div>
      <OwnAxis
        label={name}
        value={value}
        isLocked={own.form !== null}
        onPick={(picked) => {
          own.save(id, tidied({ ...skill, value: picked }));
        }}
      />
    </div>
  );
}

function OwnHead({ own }: BlockProperties): JSX.Element {
  return (
    <header className="personal-head">
      <div>
        <h2>Мои навыки</h2>
        <p className="sub small">Видите только вы и администратор</p>
      </div>
      <button
        type="button"
        className="btn"
        disabled={own.form !== null}
        onClick={() => {
          own.open(NEW_SKILL, BLANK);
        }}
      >
        + Добавить навык
      </button>
    </header>
  );
}

function Removed({ own, skill: { id, name } }: SkillProperties): JSX.Element {
  return (
    <div className="personal-head" role="status">
      <span>Удалён навык «{name}»</span>
      <button
        type="button"
        className="btn"
        onClick={() => {
          own.restore(id);
        }}
      >
        Отменить удаление
      </button>
    </div>
  );
}

/**
The own skills of a person. The keys pressed here stay here: the sheet above listens to digits.
*/
export function PersonalSkills({ skills, own: work }: PersonalSkillsProperties): JSX.Element {
  const own = { ...work, refusal: refusalWords(work, skills) };
  const isOfForm = own.form !== null && own.sent !== null;
  return (
    <section
      className="card personal"
      onKeyDown={(event) => {
        event.stopPropagation();
      }}
    >
      <fieldset className="personal-list" disabled={own.isRunning}>
        <OwnHead own={own} />
        {isFormAlone(own, skills) && <SkillForm own={own} id={NEW_SKILL} />}
        {skills.map((skill) => (
          <OwnSkill key={skill.id} own={own} skill={skill} />
        ))}
        {own.removed.map((skill) => (
          <Removed key={skill.id} own={own} skill={skill} />
        ))}
      </fieldset>
      <AskLine text={isOfForm ? "" : own.refusal} className="personal-refusal" />
    </section>
  );
}
