import assert from "node:assert/strict";
import test from "node:test";

import { RATING_MODE } from "../../contract/rating-mode.ts";
import {
  afterCard,
  modeEdit,
  pickMode,
  pickReviewer,
  reviewerEdit,
  shownMode,
  shownReviewer,
  startedPicks,
} from "./card-picks.ts";

const { withLead, withAdmin, selfOnly } = RATING_MODE;

test("an untouched mode follows the card and is not sent", () => {
  const picks = startedPicks(withAdmin);
  assert.equal(shownMode(selfOnly, picks), selfOnly);
  assert.deepEqual(modeEdit(picks), {});
  assert.equal(shownReviewer("new", picks), "new");
});

test("a chosen mode goes with the one the editing started from", () => {
  const started = startedPicks(withAdmin);
  const pickedMode = pickMode(selfOnly, started, withLead);
  assert.deepEqual(modeEdit({ ...started, pickedMode }), {
    ratingMode: withLead,
    ratingModeWas: withAdmin,
  });
});

test("a reviewer chosen back is no choice and follows the card", () => {
  const started = startedPicks(withLead);
  const there = { ...started, ...pickReviewer("x", started, "y") };
  assert.deepEqual([there.pickedReviewer, there.reviewerWas], ["y", "x"]);
  const back = { ...there, ...pickReviewer("x", there, "x") };
  assert.equal(back.pickedReviewer, null);
  assert.equal(shownReviewer("z", back), "z");
  // Against another administrator's change the same press is a choice over the reviewer seen first.
  const over = pickReviewer("z", there, "x");
  assert.deepEqual(over, { pickedReviewer: "x", reviewerWas: "x" });
});

test("the reviewer the card showed goes with the save only where a choice follows it", () => {
  const picks = { ...startedPicks(withLead), pickedReviewer: "y", reviewerWas: "x" };
  assert.deepEqual(reviewerEdit("z", picks, true), { reviewerWas: "x", pickedReviewer: "y" });
  assert.deepEqual(reviewerEdit("x", { ...picks, reviewerWas: "" }, true), {
    reviewerWas: null,
    pickedReviewer: "y",
  });
  // Nothing to choose: no lead rates, nothing was picked, or the picked one already checks.
  assert.deepEqual(reviewerEdit("x", picks, false), {});
  assert.deepEqual(reviewerEdit("x", startedPicks(withLead), true), {});
  assert.deepEqual(reviewerEdit("y", picks, true), {});
});

test("one's own card holds no mode and sends none", () => {
  const picks = { ...startedPicks(null), pickedMode: selfOnly };
  assert.deepEqual(modeEdit(picks), {});
});

test("the way back to the mode of the card is no choice", () => {
  const picks = { ...startedPicks(withLead), pickedMode: selfOnly };
  assert.equal(pickMode(withLead, picks, withLead), null);
  assert.equal(pickMode(selfOnly, startedPicks(withLead), withLead), withLead);
});

test("after a refused reviewer the mode can be changed back on the same form", () => {
  const started = { ...startedPicks(selfOnly), pickedMode: withLead, pickedReviewer: "reader" };
  const saved = afterCard(started, "lead");
  const pickedMode = pickMode(withLead, saved, selfOnly);
  assert.deepEqual(modeEdit({ ...saved, pickedMode }), {
    ratingMode: selfOnly,
    ratingModeWas: withLead,
  });
  assert.deepEqual(reviewerEdit("lead", saved, true), {
    reviewerWas: "lead",
    pickedReviewer: "reader",
  });
});
