import Link from "next/link";
import type { JSX } from "react";

import type { NextStep } from "./model.ts";

interface EmptyPeopleProperties {
  readonly message: string;
  readonly step: NextStep;
}

export function EmptyPeople({ message, step }: EmptyPeopleProperties): JSX.Element {
  return (
    <>
      <p className="sub">{message}</p>
      <p className="ad-actions">
        <Link className="btn p" href={step.href}>
          {step.label}
        </Link>
      </p>
    </>
  );
}
