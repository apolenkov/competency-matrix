import "./person-choice.css";

import type { ComponentProps, JSX } from "react";

import type { ChoiceField } from "../admin/team-fields.tsx";

interface PersonChoiceProperties extends Omit<ComponentProps<typeof ChoiceField>, "children"> {
  readonly items: readonly { readonly id: string; readonly name: string }[];
  /**
  The words of "not set"; null where the value is always set.
  */
  readonly empty?: string | null;
}

export function PersonChoice(properties: PersonChoiceProperties): JSX.Element {
  const { title, hint, note, isBusy, value, onChange, items, empty = "—" } = properties;
  const selected = items.find((item) => item.id === value)?.name ?? empty ?? "";
  return (
    <label>
      {title}
      <span className="pf-choice">
        <select
          className="btn"
          value={value}
          disabled={isBusy}
          aria-label={hint}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        >
          {empty !== null && <option value="">{empty}</option>}
          {items.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <span aria-hidden="true">{selected}</span>
      </span>
      {note && <small>{note}</small>}
    </label>
  );
}
