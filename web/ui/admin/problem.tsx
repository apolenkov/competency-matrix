import type { JSX } from "react";

export interface ProblemProperties {
  readonly text: string;
}

/**
An empty place is kept for the message, so the screen does not jump when a refusal arrives.
*/
export function Problem({ text }: ProblemProperties): JSX.Element {
  return (
    <div className="ad-alert" role="alert" aria-live="assertive">
      {text !== "" && <p className="say ad-problem">{text}</p>}
    </div>
  );
}
