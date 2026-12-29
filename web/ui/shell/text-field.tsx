import type { ChangeEvent, JSX, ReactNode } from "react";

interface TextFieldProperties {
  readonly label: ReactNode;
  readonly labelClassName?: string;
  readonly inputClassName: string;
  readonly type: "text" | "search";
  readonly inputMode?: "numeric";
  readonly value: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
}

/**
A labelled native text or search field; the caller owns the value, not the DOM event.
*/
export function TextField(properties: TextFieldProperties): JSX.Element {
  const { label, labelClassName, inputClassName, type, inputMode, value, placeholder, disabled } =
    properties;
  const change = ({ currentTarget }: ChangeEvent<HTMLInputElement>): void => {
    properties.onChange(currentTarget.value);
  };
  return (
    <label className={labelClassName}>
      {label}
      <input
        className={inputClassName}
        type={type}
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={change}
      />
    </label>
  );
}
