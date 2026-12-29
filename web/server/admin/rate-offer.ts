/**
Which sheet the card of a person may offer. The page behind the offer opens adminSheetForPerson, and that
one refuses exactly where nothing is offered; the offer must not walk the administrator into a refusal it
could have hidden.
*/
import { isHeldBack, relationTo, type Viewer } from "../../../src/logic/review/access.ts";
import type { RateAs } from "../../contract/person.ts";
import type { PrismaClient } from "../../generated/client.ts";
import type { Store } from "../store/database.ts";
import { countedMarks, currentReviewOf } from "../store/reviews.ts";
import { asAdmin } from "./work.ts";

async function offerOf(store: Store, viewer: Viewer, personId: string): Promise<RateAs | null> {
  // currentReviewOf answers only for the open period: no row means no check or a closed period.
  const review = await currentReviewOf(store, personId);
  // With only a self-rating there is nothing for the administrator to rate.
  if (
    review === null ||
    relationTo(viewer, review.row) === "self" ||
    !countedMarks(review.row).hasAdmin
  )
    return null;
  // The rule that hides the row of the dashboard. It stands before the issue: to somebody held back the
  // offer looks the same with a result and without it.
  if (isHeldBack(viewer, review.row, review.facts)) return "reviewer";
  return review.facts.isIssued ? null : "administrator";
}

export async function rateOffer(
  client: PrismaClient,
  viewer: Viewer,
  personId: string,
): Promise<RateAs | null> {
  return asAdmin(client, viewer, (store) => offerOf(store, viewer, personId));
}
