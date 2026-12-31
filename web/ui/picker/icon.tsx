import type { JSX } from "react";

const SHAPES = {
  down: "M4.5 6.5 8 10l3.5-3.5",
  right: "M6.5 4.5 10 8l-3.5 3.5",
  arrowUp: "M8 12.5V3.5M4.5 7 8 3.5 11.5 7",
  arrowDown: "M8 3.5v9M4.5 9 8 12.5 11.5 9",
  check: "m3 8.5 3.2 3.2L13 5",
  find: "M7.2 12a4.8 4.8 0 1 0 0-9.6 4.8 4.8 0 0 0 0 9.6Zm3.5-1.3 2.8 2.8",
  menu: "M2.4 4.8h11.2M2.4 8h11.2M2.4 11.2h11.2",
  close: "m3.5 3.5 9 9m0-9-9 9",
  more: "M3 8h.01M8 8h.01M13 8h.01",
  tune: "M2.4 5.2h6m3.2 0h2M2.4 10.8h2m3.2 0h6M10 3.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2ZM6 9.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Z",
};

export type IconShape = keyof typeof SHAPES;

export function Icon({ shape }: { readonly shape: IconShape }): JSX.Element {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={SHAPES[shape]} />
    </svg>
  );
}
