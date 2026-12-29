import type { JSX } from "react";

/**
The words the screen shows where the mistake was made; empty keeps the place silent.
The books and the roles each keep their own color of the line, so the class comes from the screen.
*/
export function AskLine({
  text,
  className,
}: {
  readonly text: string;
  readonly className: string;
}): JSX.Element | null {
  if (text === "") return null;
  return (
    <p className={className} role="alert">
      {text}
    </p>
  );
}
