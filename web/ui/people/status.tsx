import type { JSX } from "react";

import type { PeopleListRow as Row } from "../../contract/people.ts";
import { emptyRole } from "./grouping.ts";
export function Status({ row }: { readonly row: Row }): JSX.Element {
  if (row.assessed === null) return <span className="tag i">{emptyRole(row)}</span>;
  if (row.pendingReason !== undefined) return <span className="tag w">{row.pendingReason}</span>;
  const done = row.isFemale ? "оценена" : "оценён";
  return (
    <span className={row.assessed ? "tag" : "tag w"}>{row.assessed ? done : `не ${done}`}</span>
  );
}
