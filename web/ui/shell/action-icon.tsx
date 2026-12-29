import "./shell.css";

import type { JSX } from "react";

type IconName = "add" | "edit" | "delete" | "up" | "down" | "back" | "left" | "right" | "out";

export interface ActionIconProperties {
  readonly icon: IconName;
  /**
  The accessible name; shown under the icon when isCaptioned.
  */
  readonly label: string;
  readonly onClick: () => void;
  /**
  The screen waits for the server: the button takes no press.
  */
  readonly isBusy: boolean;
  readonly isCaptioned?: boolean;
}

/**
Contour signs on the grid of 24, the same as in the prototype.
*/
const SHAPES: Readonly<Record<IconName, string>> = {
  add: "M12 5v14M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  delete: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  up: "M5 15l7-7 7 7",
  down: "M5 9l7 7 7-7",
  back: "M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H8",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  out: "M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 20c0-4 3-6 7-6s7 2 7 6M17 8h5",
};

/**
The contour sign of the action.
*/
function Sign({ icon }: { readonly icon: IconName }): JSX.Element {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={SHAPES[icon]} />
    </svg>
  );
}

/**
An icon button: the zone of 44 px, the word of the action beside it when isCaptioned.
The class of the icon lets the caption give way to the sign alone on a narrow screen.
*/
export function ActionIcon({
  icon,
  label,
  onClick,
  isCaptioned,
  isBusy,
}: ActionIconProperties): JSX.Element {
  const isWithCaption = isCaptioned === true;
  return (
    <button
      type="button"
      className={`ib ib-${icon}${isWithCaption ? " ibt" : ""}`}
      aria-label={label}
      title={label}
      disabled={isBusy}
      onClick={onClick}
    >
      <Sign icon={icon} />
      {isWithCaption ? <small>{label}</small> : null}
    </button>
  );
}
