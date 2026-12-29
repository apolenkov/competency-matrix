import type { JSX } from "react";

import type { PairedSkill } from "../../contract/result.ts";
import { type DiffFilter, pairLine, pairStats } from "./model.ts";

/**
The heading of the comparison, where the words beside the score lead.
*/
export const COMPARISON_ID = "comparison";

interface PairLinkProperties {
  readonly skills: readonly PairedSkill[];
  readonly onDiff: (filter: DiffFilter) => void;
}

/**
The arrow of the transition, drawn beside the words. It only repeats the direction the words
already tell, so the screen reader keeps to the link text alone.
*/
function PairArrow(): JSX.Element {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M12 4.5v14M6 13l6 6 6-6" />
    </svg>
  );
}

/**
Brings the comparison heading into view and moves the focus there, so the keyboard goes on from
the section, not from the link.
*/
function focusComparison(): void {
  const heading = document.querySelector<HTMLElement>(`#${COMPARISON_ID}`);
  if (heading === null) return;
  heading.scrollIntoView({ block: "start" });
  heading.focus({ preventScroll: true });
}

/**
How far the two ratings are apart, beside the score. The press shows the differences below; the address keeps
the filter as after a press on the filter itself, without one more step back.
*/
export function PairLink({ skills, onDiff }: PairLinkProperties): JSX.Element | null {
  const stats = pairStats(skills);
  const line = pairLine(stats);
  if (line === "") return null;
  if (stats.compared === stats.equal) return <small className="al-pair">{line}</small>;
  return (
    <a
      className="al-pair"
      href={`#${COMPARISON_ID}`}
      title="Показать расхождения"
      onClick={(event): void => {
        event.preventDefault();
        onDiff("diff");
        focusComparison();
      }}
    >
      {line}
      <PairArrow />
    </a>
  );
}
