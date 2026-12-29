/**
The reviews a viewer checks, in the open period or an ended one, without the right to read the self-rating yet.
The journal, the queue of personal skills and the decisions about them all keep silent by this one list.
*/
import { canReadSelf, type Viewer } from "../../../src/logic/review/access.ts";
import type { Store } from "../store/database.ts";
import { lastReviewIds, reviewsCheckedBy } from "../store/reviews.ts";

export interface HeldBack {
  /**
  Every review the viewer checks, finished with or not.
  */
  readonly checkedIds: readonly string[];
  readonly reviewIds: readonly string[];
  /**
  Whose personal skills stay unseen. They belong to no period, so only the last review of the person counts:
  an earlier one can be answered no more and would hide them for good.
  */
  readonly personIds: readonly string[];
}

export async function heldBackFrom(store: Store, viewer: Viewer): Promise<HeldBack> {
  const checked = await reviewsCheckedBy(store, viewer.personId);
  const heldBack = checked.filter(({ row, facts }) => !canReadSelf(viewer, row, facts));
  const last = await lastReviewIds(
    store,
    heldBack.map(({ row }) => row.personId),
  );
  return {
    checkedIds: checked.map(({ row }) => row.id),
    reviewIds: heldBack.map(({ row }) => row.id),
    personIds: heldBack.filter(({ row }) => last.has(row.id)).map(({ row }) => row.personId),
  };
}
