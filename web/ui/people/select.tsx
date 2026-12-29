import type { JSX, ReactNode, RefObject } from "react";

import { Icon } from "../picker/icon.tsx";

export interface SelectProperties {
  /**
  The full name for the screen reader where the words beside the list are not enough.
  */
  readonly hint?: string;
  readonly isBusy?: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly children: ReactNode;
  /**
  The list itself, for a screen that calls the cursor into it.
  */
  readonly field?: RefObject<HTMLSelectElement | null>;
}

/**
A list with its own arrow: the native one cannot be moved off the frame.
*/
export function Select(properties: SelectProperties): JSX.Element {
  const { hint, isBusy = false, value, onChange, children, field } = properties;
  return (
    <span className="pl-select">
      <select
        ref={field}
        aria-label={hint}
        value={value}
        disabled={isBusy}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {children}
      </select>
      <Icon shape="down" />
    </span>
  );
}
