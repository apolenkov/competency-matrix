import type { PeopleListRow } from "../../contract/people.ts";
import { byLead } from "../people/grouping.ts";
import type { Ask } from "../shell/ask.ts";
import { canRateNow, countedRows, waitingFirst } from "./dashboard-model.ts";

/**
Everybody the dashboard counts as still without a rating, in the order of its cards.
*/
export function unratedPeople(
  rows: readonly PeopleListRow[],
  viewerId: string,
): readonly PeopleListRow[] {
  return byLead(countedRows(rows, viewerId))
    .flatMap((group) => waitingFirst(group.rows, viewerId))
    .filter((row) => row.personId !== viewerId && row.assessed === false);
}

/**
Those of them the viewer may rate now.
*/
export function waitingPeople(
  rows: readonly PeopleListRow[],
  viewerId: string,
): readonly PeopleListRow[] {
  return unratedPeople(rows, viewerId).filter((row) => canRateNow(row, viewerId));
}

const LIMIT = 5;
export function closingAsk(names: readonly string[]): Ask {
  const rest = names.length - LIMIT;
  const more = rest > 0 ? ` и ещё ${String(rest)}` : "";
  const note =
    names.length === 0 ? "" : `Ещё не оценены: ${names.slice(0, LIMIT).join(", ")}${more}.`;
  return { question: "Ответы больше нельзя будет изменить. Продолжить?", note };
}
