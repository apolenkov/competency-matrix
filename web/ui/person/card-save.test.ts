// The card as the form sends it: the picks, the two requests and what is remembered between two presses.
import assert from "node:assert/strict";
import test from "node:test";

import { RATING_MODE } from "../../contract/rating-mode.ts";
import { pickReviewer, reviewerEdit, startedPicks } from "./card-picks.ts";
import { sendCard } from "./card-save.ts";

/**
The rules of the server that matter here: a save over another reviewer is refused, the save of a new team hands
the check to its lead, and "reader" has seen the self-rating.
*/
function form() {
  const database = {
    reviewer: "lead",
    problem: "",
    name(reviewer: string): void {
      database.reviewer = reviewer;
    },
  };
  let picks = startedPicks(RATING_MODE.withLead);
  const didAct = async (work: (server: typeof database) => Promise<unknown>): Promise<boolean> => {
    try {
      await work(database);
      return true;
    } catch (error) {
      database.problem = error instanceof Error ? error.message : "unknown";
      return false;
    }
  };
  let pending: string | undefined;
  const press = async (next: string, link: "up" | "lost" | "reply" = "up"): Promise<string> => {
    // A refresh from the first request can finish before the second request is taken.
    const shown = pending ?? database.reviewer;
    database.problem = "";
    if (next !== picks.pickedReviewer) pending = undefined;
    picks = { ...picks, ...pickReviewer(shown, picks, next) };
    const edit = reviewerEdit(shown, picks, true);
    const sent = await sendCard(didAct, {
      pending,
      saveCard: async (server) => {
        await Promise.resolve();
        const { reviewerWas } = edit;
        assert.ok(reviewerWas === undefined || reviewerWas === server.reviewer, "stale");
        server.name("team lead");
        return server.reviewer;
      },
      choose: async (server, reviewerWas) => {
        await Promise.resolve();
        assert.ok(link !== "lost", "no connection");
        if (next === server.reviewer) return;
        assert.equal(reviewerWas, server.reviewer, "stale");
        assert.notEqual(next, "reader", "has read");
        server.name(next);
        assert.ok(link !== "reply", "no reply");
      },
    });
    pending = sent.reviewerWas;
    if (pending !== undefined) picks = { ...picks, reviewerWas: pending };
    return database.problem;
  };
  return { db: database, press };
}

test("a choice after a refused one is not blamed on another administrator", async () => {
  const { db, press } = form();
  assert.equal(await press("reader"), "has read");
  assert.equal(await press("other"), "");
  assert.equal(db.reviewer, "other");
});

test("a repeat after a lost connection is not blamed on another administrator", async () => {
  const { db, press } = form();
  assert.equal(await press("other", "lost"), "no connection");
  assert.equal(await press("other"), "");
  assert.equal(db.reviewer, "other");
});

test("a lost reply after the reviewer was changed repeats just the choice", async () => {
  const { db, press } = form();
  assert.equal(await press("other", "reply"), "no reply");
  assert.equal(db.reviewer, "other");
  assert.equal(await press("other"), "");
  assert.equal(db.reviewer, "other");
});

test("a different reviewer after the lost reply is still protected", async () => {
  const { db, press } = form();
  assert.equal(await press("other", "reply"), "no reply");
  db.name("another");
  assert.match(await press("other"), /^stale/u);
  assert.equal(db.reviewer, "another");
});
