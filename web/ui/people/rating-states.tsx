import type { JSX } from "react";

import type { PeopleListRow as Row, RatingSides } from "../../contract/people.ts";
import { RATING_MODE } from "../../contract/rating-mode.ts";
import { emptyRole, sideWord } from "./grouping.ts";

function OtherState({ row, sides }: { readonly row: Row; readonly sides: RatingSides }) {
  if (sides.isAlone) return <span className="tag i">Лид: не нужен</span>;
  const who = row.ratingMode === RATING_MODE.withAdmin ? "Админ" : "Лид";
  const isThere = row.isLeadSent === true;
  return (
    <span className={isThere ? "tag" : "tag w"}>
      {who}: {sideWord(isThere, row)}
    </span>
  );
}

/**
The state of a person as its two halves: the self-rating, and the rating of the lead or of the
administrator in their place. A person out of the assessment has one word for both.
*/
export function RatingStates({ row }: { readonly row: Row }): JSX.Element {
  const { sides } = row;
  if (sides === null) {
    return (
      <span className="pl-states">
        <span className="tag i">{emptyRole(row)}</span>
      </span>
    );
  }
  return (
    <span className="pl-states">
      <span className={sides.isOwnSent ? "tag" : "tag w"}>
        Сам: {sideWord(sides.isOwnSent, row)}
      </span>
      <OtherState row={row} sides={sides} />
    </span>
  );
}
