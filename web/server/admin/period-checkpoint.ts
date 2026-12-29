import type { Viewer } from "../../../src/logic/review/access.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { dayAndTime } from "../review/wording.ts";
import type { Store } from "../store/database.ts";
import { lockPeriods, openPeriodRow } from "../store/periods.ts";
import { IN_ASSESSMENT, lockCurrentReviews } from "../store/reviews.ts";
import { asAdmin } from "./work.ts";

/**
Only the frozen inputs and already issued results belong in the checkpoint. No account records.
*/
async function capture(store: Store, periodId: string) {
  const period = await store.period.findUniqueOrThrow({
    where: { id: periodId },
    select: { catalog: true, code: true, roleRenames: true },
  });
  const reviews = await store.review.findMany({
    where: { ...IN_ASSESSMENT, periodId },
    orderBy: { id: "asc" },
    select: {
      id: true,
      personId: true,
      role: true,
      reviewerId: true,
      assignedLevel: true,
      person: { select: { ratingMode: true } },
      ratings: {
        where: { sentAt: { not: null } },
        select: { skillId: true, side: true, value: true, cannotRate: true, note: true },
      },
      results: { orderBy: { number: "desc" }, take: 1, select: { number: true, content: true } },
      revisions: { orderBy: { seq: "desc" }, take: 1, select: { id: true, entries: true } },
    },
  });
  return { ...period, reviews };
}

/**
A checkpoint and an edit cannot interleave. No score or answer crosses the admin call.
*/
export function checkpointPeriod(
  client: PrismaClient,
  viewer: Viewer,
  periodId: string,
): Promise<{ readonly id: string; readonly at: string }> {
  return asAdmin(client, viewer, async (store) => {
    await lockPeriods(store);
    await lockCurrentReviews(store);
    const period = await openPeriodRow(store);
    refuseIf(period?.id !== periodId, "Период изменился. Обновите страницу.");
    const snapshot = await capture(store, periodId);
    const saved = await store.periodCheckpoint.create({
      data: { actorId: viewer.personId, periodId, snapshot, at: new Date() },
      select: { id: true, at: true },
    });
    return { id: saved.id, at: dayAndTime(saved.at) };
  });
}
