import {
  type ChangeEvent,
  type JSX,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
} from "react";

/**
The form words the screen shows where the mistake was made; empty keeps the place silent.
*/
function NameAsk({ ask }: { readonly ask: string }): JSX.Element | null {
  if (ask === "") return null;
  return (
    <p className="tm-ask" role="alert">
      {ask}
    </p>
  );
}

export interface NameProperties {
  readonly title: string;
  readonly name: string;
  readonly isBusy: boolean;
  readonly onName: (value: string) => void;
  /**
  The field itself, for a form that calls the cursor into it.
  */
  readonly field?: RefObject<HTMLInputElement | null>;
}

export function NameField({ title, name, isBusy, onName, field }: NameProperties): JSX.Element {
  return (
    <label>
      {title}
      <input
        ref={field}
        className="ad-input"
        type="text"
        value={name}
        disabled={isBusy}
        onChange={(event) => {
          onName(event.target.value);
        }}
      />
    </label>
  );
}

/**
The first name line of a form that opens on the spot: the cursor stands in it at once, so the first
keystroke is never lost.
*/
export function FirstField(properties: Omit<NameProperties, "field">): JSX.Element {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  return <NameField {...properties} field={field} />;
}

interface ChoiceProperties {
  readonly title: string;
  /**
  The full name of the choice for the screen reader, such as the team it belongs to.
  */
  readonly hint: string;
  /**
  A visible word under the choice, such as why it is locked.
  */
  readonly note?: string;
  readonly isBusy: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly children: ReactNode;
}

export function ChoiceField({
  title,
  hint,
  note = "",
  isBusy,
  value,
  onChange,
  children,
}: ChoiceProperties): JSX.Element {
  const pick = (event: ChangeEvent<HTMLSelectElement>): void => {
    onChange(event.target.value);
  };
  return (
    <label>
      {title}
      <select className="btn" value={value} disabled={isBusy} aria-label={hint} onChange={pick}>
        {children}
      </select>
      {note === "" ? null : <small>{note}</small>}
    </label>
  );
}

interface CancelProperties {
  readonly isBusy: boolean;
  readonly onCancel: () => void;
}

export function Cancel({ isBusy, onCancel }: CancelProperties): JSX.Element {
  return (
    <button type="button" className="btn" disabled={isBusy} onClick={onCancel}>
      Отмена
    </button>
  );
}

interface FormEndProperties extends CancelProperties {
  /**
  The deed of the form, the word on its main button.
  */
  readonly title: string;
  readonly ask: string;
}

/**
The end of every form that opens on the spot: the deed, the way back and what the name lacks.
*/
export function FormEnd({ title, ask, isBusy, onCancel }: FormEndProperties): JSX.Element {
  return (
    <>
      <button type="submit" className="btn p" disabled={isBusy}>
        {title}
      </button>
      <Cancel isBusy={isBusy} onCancel={onCancel} />
      <NameAsk ask={ask} />
    </>
  );
}
