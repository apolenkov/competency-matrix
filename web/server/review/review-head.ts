import type { RatingsView } from "../../contract/admin.ts";
import { type OpenedReview, shownReviewer } from "../store/reviews.ts";
import { periodTitle } from "./wording.ts";

type ReviewHead = Pick<
  RatingsView,
  "reviewId" | "personName" | "roleName" | "reviewerName" | "periodTitle"
>;

/**
Whose review it is, the same words at the head of the comparison and of the talk.
*/
export function headOf({ row }: OpenedReview): ReviewHead {
  return {
    reviewId: row.id,
    personName: row.person.name,
    roleName: row.role,
    reviewerName: shownReviewer(row)?.name ?? "",
    periodTitle: periodTitle(row.period.code),
  };
}
