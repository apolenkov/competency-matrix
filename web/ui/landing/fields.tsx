"use client";

import { type JSX, useState } from "react";

export interface FieldProperties {
  readonly id: string;
  /**
  What stands in the field from the start; the browser keeps what is typed after it.
  */
  readonly initial?: string;
  readonly error: string | undefined;
  readonly isBusy: boolean;
  readonly onEdit: () => void;
}

interface PasswordProperties extends FieldProperties {
  readonly title: string;
  readonly autoComplete: "current-password" | "new-password";
}

/**
The text of a field of the form by its id. The fields are read at the press and not kept in the state: a
browser may fill them in before the page comes alive.
*/
export function textIn(form: HTMLFormElement, id: string): string {
  const field = form.elements.namedItem(id);
  return field instanceof HTMLInputElement ? field.value : "";
}

function WarnIcon(): JSX.Element {
  return (
    <svg className="lc-i" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M10 3 2.5 16.5h15z" />
      <path d="M10 8.5v3.5M10 14.3v.1" />
    </svg>
  );
}

function EyeIcon(): JSX.Element {
  return (
    <svg className="lc-i" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" />
      <circle cx="10" cy="10" r="2.3" />
    </svg>
  );
}

interface ErrorProperties {
  readonly id: string;
  readonly error: string | undefined;
  readonly isTall?: boolean;
}

/**
The line under a field keeps its height with no error, so the fields never move.
*/
function ErrorLine({ id, error, isTall = false }: ErrorProperties): JSX.Element {
  return (
    <p className={isTall ? "lc-err lc-tall" : "lc-err"} id={id} role="alert">
      {error !== undefined && <WarnIcon />}
      {error !== undefined && <span>{error}</span>}
    </p>
  );
}

function errorIdOf(id: string): string {
  return `${id}-error`;
}

export function EmailField({ id, initial, error, isBusy, onEdit }: FieldProperties): JSX.Element {
  return (
    <div className="lc-f">
      <label htmlFor={id}>Почта</label>
      <div className="lc-box">
        <input
          id={id}
          type="email"
          autoComplete="username"
          defaultValue={initial}
          readOnly={isBusy}
          aria-invalid={error !== undefined}
          aria-describedby={errorIdOf(id)}
          onChange={onEdit}
        />
      </div>
      <ErrorLine id={errorIdOf(id)} error={error} />
    </div>
  );
}

function EyeButton({
  isShown,
  onToggle,
}: {
  readonly isShown: boolean;
  readonly onToggle: () => void;
}): JSX.Element {
  return (
    <button
      className="lc-eye"
      type="button"
      aria-pressed={isShown}
      aria-label="Показать пароль"
      onClick={onToggle}
    >
      <EyeIcon />
    </button>
  );
}

export function PasswordField(properties: PasswordProperties): JSX.Element {
  const { id, title, autoComplete, initial, error, isBusy, onEdit } = properties;
  const [isShown, setShown] = useState(false);
  return (
    <div className="lc-f">
      <label htmlFor={id}>{title}</label>
      <div className="lc-box">
        <input
          id={id}
          className="lc-pw"
          type={isShown ? "text" : "password"}
          autoComplete={autoComplete}
          defaultValue={initial}
          readOnly={isBusy}
          aria-invalid={error !== undefined}
          aria-describedby={errorIdOf(id)}
          onChange={onEdit}
        />
        <EyeButton
          isShown={isShown}
          onToggle={() => {
            setShown(!isShown);
          }}
        />
      </div>
      <ErrorLine id={errorIdOf(id)} error={error} isTall />
    </div>
  );
}

/**
The main button doubles as the wait line, so the card is just as high while the answer is on its way.
*/
export function GoButton({
  isBusy,
  word,
  waiting,
}: {
  readonly isBusy: boolean;
  readonly word: string;
  readonly waiting: string;
}): JSX.Element {
  return (
    <button className="btn lc-main" type="submit">
      {isBusy && <span className="lc-spin" aria-hidden="true" />}
      {isBusy ? waiting : word}
    </button>
  );
}
