import type { JSX } from "react";

const TONES = 5;

/**
The same name always gets the same color.
*/
function toneOf(name: string): number {
  const codes = Array.from(name, (letter) => letter.codePointAt(0) ?? 0);
  return codes.reduce((sum, code) => sum + code, 0) % TONES;
}

function initialsOf(name: string): string {
  return name
    .split(" ")
    .map((word) => word.charAt(0))
    .join("")
    .slice(0, 2);
}

export function Avatar({ name }: { readonly name: string }): JSX.Element {
  return (
    <span className={`av t${String(toneOf(name))}`} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}
