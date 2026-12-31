"use client";

import { type JSX, useState } from "react";

import type { Correction } from "../../contract/result.ts";
import type { LeadSheet, Rating } from "../../contract/sheet.ts";
import { Scale } from "../scale.tsx";

export interface CorrectionListProperties {
  readonly sheet: LeadSheet;
  readonly busy: boolean;
  readonly onCorrect: (correction: Correction) => Promise<boolean>;
}

type LeadSkill = LeadSheet["skills"][number];

interface CorrectionFormProperties {
  readonly skill: LeadSkill;
  readonly note: string;
  readonly value: Rating | null;
  readonly text: string;
  readonly isSaved: boolean;
  readonly busy: boolean;
  readonly onValue: (value: Rating) => void;
  readonly onText: (text: string) => void;
  readonly onSave: () => void;
}

function CorrectionText({
  skillName,
  text,
  busy,
  onText,
}: {
  readonly skillName: string;
  readonly text: string;
  readonly busy: boolean;
  readonly onText: (text: string) => void;
}): JSX.Element {
  return (
    <textarea
      className="inp"
      name="correction-reason"
      rows={1}
      disabled={busy}
      aria-label={`Почему меняете оценку: ${skillName}`}
      placeholder="Почему меняете оценку…"
      value={text}
      onChange={(event) => {
        onText(event.target.value);
      }}
    />
  );
}

function CorrectionForm(properties: CorrectionFormProperties): JSX.Element {
  const { skill, note, value, text, isSaved, busy, onValue, onText, onSave } = properties;
  const canSave = value !== null && !busy;
  return (
    <li className="correction-item">
      <p>
        <b>{skill.name}</b>
      </p>
      <p className="sub small">{note}</p>
      <Scale
        label={`Новая оценка: ${skill.name}`}
        value={value}
        disabled={busy}
        onChange={onValue}
      />
      <div className="correction-row">
        <CorrectionText skillName={skill.name} text={text} busy={busy} onText={onText} />
        <button type="button" className="btn p" disabled={!canSave} onClick={onSave}>
          Сохранить поправку
        </button>
      </div>
      {isSaved && (
        <span className="sub small" role="status">
          Поправка сохранена
        </span>
      )}
    </li>
  );
}

interface CorrectionItemProperties {
  readonly skill: LeadSkill;
  readonly reason: string;
  readonly busy: boolean;
  readonly onCorrect: (correction: Correction) => Promise<boolean>;
}

interface CorrectionState {
  readonly value: Rating | null;
  readonly text: string;
  readonly isSaved: boolean;
  readonly changeValue: (next: Rating) => void;
  readonly changeText: (next: string) => void;
  readonly save: () => void;
}

function useCorrection(properties: CorrectionItemProperties): CorrectionState {
  const { skill, busy, onCorrect } = properties;
  const [value, setValue] = useState<Rating | null>(skill.value);
  const [text, setText] = useState("");
  /* The words as they went to the server: the screen says "saved" only while the
     field still holds exactly those words, like the deal editor does. */
  const [savedText, setSavedText] = useState<string | null>(null);
  const changeValue = (next: Rating): void => {
    setValue(next);
    setSavedText(null);
  };
  const changeText = (next: string): void => {
    setText(next);
  };
  const save = (): void => {
    if (value === null || busy) return;
    const sending = text;
    void onCorrect({ skillId: skill.id, value, reason: sending }).then((isDone: boolean): void => {
      if (isDone) setSavedText(sending);
    });
  };
  const isSaved = savedText !== null && text === savedText;
  return { value, text, isSaved, changeValue, changeText, save };
}

function CorrectionItem(properties: CorrectionItemProperties): JSX.Element {
  const { skill, reason, busy } = properties;
  const state = useCorrection(properties);
  const note = reason === "" ? "Нужно уточнить оценку" : `Администратор: ${reason}`;
  return (
    <CorrectionForm
      skill={skill}
      note={note}
      value={state.value}
      text={state.text}
      isSaved={state.isSaved}
      busy={busy}
      onValue={state.changeValue}
      onText={state.changeText}
      onSave={state.save}
    />
  );
}

/**
Administrator requests on the lead's sheet: their words only, nothing of the employee.
*/
export function CorrectionList(properties: CorrectionListProperties): JSX.Element | null {
  const { sheet, busy, onCorrect } = properties;
  if (sheet.toCorrect.length === 0) return null;
  return (
    <section className="say correction-box" aria-label="Просьбы администратора">
      <p>
        <b>Просьба уточнить оценку.</b> <span>Поправьте отмеченные навыки и напишите, почему.</span>
      </p>
      <ul className="correction-list">
        {sheet.toCorrect.map((request) => {
          const skill = sheet.skills.find((row) => row.id === request.skillId);
          if (skill === undefined) return null;
          return (
            <CorrectionItem
              key={request.skillId}
              skill={skill}
              reason={request.reason}
              busy={busy}
              onCorrect={onCorrect}
            />
          );
        })}
      </ul>
    </section>
  );
}
