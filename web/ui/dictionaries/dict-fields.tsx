"use client";

import "./dictionaries.css";

import type { ChangeEvent, JSX } from "react";

import type { DictionaryRow } from "../../contract/dictionaries.ts";
import { Cancel, ChoiceField, NameField } from "../admin/team-fields.tsx";
import { TextField } from "../shell/text-field.tsx";
import type { Draft, SideKind } from "./model.ts";

interface FieldProperties {
  readonly draft: Draft;
  readonly isBusy: boolean;
  readonly onChange: (draft: Draft) => void;
}

/**
The pick of a book line: the usual grade of a job title, the expected level of a grade.
*/
function ReferencePick(properties: {
  readonly isJob: boolean;
  readonly fields: FieldProperties;
  readonly refs: readonly DictionaryRow[];
}): JSX.Element {
  const { isJob, fields, refs } = properties;
  const { draft, isBusy, onChange } = fields;
  const value = isJob ? draft.gradeId : draft.expectedLevelId;
  const set = (id: string): void => {
    onChange(isJob ? { ...draft, gradeId: id } : { ...draft, expectedLevelId: id });
  };
  return (
    <ChoiceField
      title={isJob ? "Обычный грейд" : "Ожидаемый уровень"}
      hint={isJob ? "Обычный грейд должности" : "Ожидаемый уровень грейда"}
      isBusy={isBusy}
      value={value}
      onChange={set}
    >
      {isJob && <option value="">—</option>}
      {refs.map((row) => (
        <option key={row.id} value={row.id}>
          {isJob ? row.name : `${row.name} · баллы от ${String(row.from ?? 0)}`}
        </option>
      ))}
    </ChoiceField>
  );
}

function PointsField(properties: {
  readonly value: string;
  readonly isBusy: boolean;
  readonly isBottom: boolean;
  readonly onChange: (value: string) => void;
}): JSX.Element {
  const { value, isBusy, isBottom, onChange } = properties;
  return (
    <TextField
      label="Баллы от"
      inputClassName="btn"
      type="text"
      inputMode="numeric"
      value={value}
      disabled={isBusy || isBottom}
      onChange={onChange}
    />
  );
}

function AboutField(properties: { readonly fields: FieldProperties }): JSX.Element {
  const { draft, isBusy, onChange } = properties.fields;
  return (
    <NameField
      title="Пояснение"
      name={draft.about}
      isBusy={isBusy}
      onName={(about) => {
        onChange({ ...draft, about });
      }}
    />
  );
}

export interface FormProperties {
  readonly isJob: boolean;
  readonly side: SideKind;
  readonly fields: FieldProperties;
  /**
  The book the fields choose from: grades for a job title, levels for a grade.
  */
  readonly refs: readonly DictionaryRow[];
  /**
  The level whose threshold stays zero.
  */
  readonly isBottom: boolean;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

function FormFooter(properties: {
  readonly isBusy: boolean;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const { isBusy, onSave, onCancel } = properties;
  return (
    <div className="dg-form-acts">
      <button type="button" className="btn p" disabled={isBusy} onClick={onSave}>
        Сохранить
      </button>
      <Cancel isBusy={isBusy} onCancel={onCancel} />
    </div>
  );
}

/**
What this book adds next to the name: a pick, a threshold or a note.
*/
function SideField(properties: FormProperties): JSX.Element | null {
  const { isJob, side, fields, refs, isBottom } = properties;
  const { draft, isBusy, onChange } = fields;
  if (side === "none") return null;
  const setFrom = (from: string): void => {
    onChange({ ...draft, from });
  };
  const points = { value: draft.from, isBusy, isBottom, onChange: setFrom };
  if (side === "points") return <PointsField {...points} />;
  return side === "about" ? (
    <AboutField fields={fields} />
  ) : (
    <ReferencePick isJob={isJob} fields={fields} refs={refs} />
  );
}

/**
The fields of a book line: the name everywhere, then what only this book carries.
*/
export function EntryForm(properties: FormProperties): JSX.Element {
  const { fields, onSave, onCancel } = properties;
  const { draft, isBusy, onChange } = fields;
  const saveOnEnter = (event: { preventDefault: () => void }): void => {
    event.preventDefault();
    onSave();
  };
  return (
    <div className="dg-form">
      <form className="dg-form-fields" onSubmit={saveOnEnter}>
        <NameField
          title="Название"
          name={draft.name}
          isBusy={isBusy}
          onName={(name) => {
            onChange({ ...draft, name });
          }}
        />
        <SideField {...properties} />
      </form>
      <FormFooter isBusy={isBusy} onSave={onSave} onCancel={onCancel} />
    </div>
  );
}

export function ChangeSelect(properties: {
  readonly rows: readonly DictionaryRow[];
  readonly value: string;
  readonly isBusy: boolean;
  readonly onChange: (value: string) => void;
}): JSX.Element {
  const { rows, value, isBusy, onChange } = properties;
  const pick = (event: ChangeEvent<HTMLSelectElement>): void => {
    onChange(event.target.value);
  };
  return (
    <select className="btn" value={value} disabled={isBusy} aria-label="Замена" onChange={pick}>
      {rows.map((row) => (
        <option key={row.id} value={row.id}>
          {row.name}
        </option>
      ))}
    </select>
  );
}
