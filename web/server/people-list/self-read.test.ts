import assert from "node:assert/strict";
import test from "node:test";

import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  choiceOf,
  person,
  refusal,
  reviewerOf,
  shortCourse,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";

for (const isSent of [false, true]) {
  test(
    "assign after opening people with " + (isSent ? "sent answers" : "draft answers"),
    async (t) => {
      const client = await training(t);
      const { reviewId } = await shortCourse(client);
      const reviewerId = "anna-berezova";
      await client.person.update({ where: { id: reviewerId }, data: { isAdmin: true } });
      await client.rating.updateMany({ where: { reviewId, side: "LEAD" }, data: { value: 3 } });
      if (!isSent)
        await client.rating.updateMany({
          where: { reviewId, side: "SELF" },
          data: { sentAt: null },
        });
      const api = callerOf(client, person(reviewerId, { isAdmin: true }));
      const { rows } = await api.people();
      assert.equal(rows.find((row) => row.personId === WAITING)?.assessed, isSent);
      const count = await client.selfRead.count({ where: { reviewId, readerId: reviewerId } });
      const assignment = callerOf(client, ADMIN).assignReviewer(
        await choiceOf(client, reviewId, reviewerId),
      );
      if (isSent) {
        assert.match(await refusal(assignment), /уже видел самооценку/u);
        assert.equal(count, 1);
      } else {
        await assignment;
        assert.equal(await reviewerOf(client, WAITING), reviewerId);
        assert.equal(count, 0);
      }
    },
  );
}
