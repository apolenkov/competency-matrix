import Link from "next/link";
import type { JSX } from "react";

import type { AdminRow } from "../../contract/admin.ts";

/**
The way from the analysis to the card of the person: the grade against the skills is already
said by the line of the head, and the card carries the rest.
*/
export function AnalysisFacts({ row }: { readonly row: AdminRow }): JSX.Element {
  return (
    <Link className="link" href={`/admin/person/${row.personId}`}>
      Открыть карточку
    </Link>
  );
}
