/**
Requests to look at a skill again: of the employee about the result, of the administrator to the tech lead.
*/
import type { Store } from "./database.ts";

export interface StoredRequest {
  readonly id: string;
  readonly skillId: string;
  readonly example: string;
  readonly askedAt: Date;
  readonly isAccepted: boolean | null;
  readonly reply: string;
  readonly closedAt: Date | null;
  readonly byAdmin: boolean;
}

/**
All requests of the review, the earliest first.
*/
export async function readRequests(store: Store, reviewId: string): Promise<StoredRequest[]> {
  return store.reconsideration.findMany({
    where: { reviewId },
    orderBy: [{ askedAt: "asc" }, { id: "asc" }],
    omit: { reviewId: true },
  });
}

export interface AskedCorrection {
  readonly skillId: string;
  /**
  Empty when only the employee's request allows the correction.
  */
  readonly reason: string;
}

/**
Skills the tech lead may correct now, with the words of the administrator. The query takes nothing of what the
employee wrote, nor the answers to them: both may name the self-rating.
*/
export async function askedCorrections(store: Store, reviewId: string): Promise<AskedCorrection[]> {
  const where = { reviewId, isAccepted: true, closedAt: null };
  const asked = await store.reconsideration.findMany({
    where,
    orderBy: [{ askedAt: "asc" }, { id: "asc" }],
    select: { skillId: true },
  });
  const words = await store.reconsideration.findMany({
    where: { ...where, byAdmin: true },
    select: { skillId: true, reply: true },
  });
  const reasons = new Map(words.map(({ skillId, reply }) => [skillId, reply]));
  const skillIds = [...new Set(asked.map(({ skillId }) => skillId))];
  return skillIds.map((skillId) => ({ skillId, reason: reasons.get(skillId) ?? "" }));
}

export async function addRequest(
  store: Store,
  request: {
    readonly reviewId: string;
    readonly skillId: string;
    readonly example?: string;
    readonly byAdmin?: boolean;
    readonly isAccepted?: boolean;
    readonly reply?: string;
  },
): Promise<void> {
  await store.reconsideration.create({ data: { example: "", ...request } });
}

/**
A declined request is closed at once, an accepted one waits for the new result.
*/
export async function writeAnswer(
  store: Store,
  requestId: string,
  answer: { readonly isAccepted: boolean; readonly reply: string },
): Promise<void> {
  await store.reconsideration.update({
    where: { id: requestId },
    data: { ...answer, closedAt: answer.isAccepted ? null : new Date() },
  });
}

export async function closeAccepted(store: Store, reviewId: string): Promise<void> {
  await store.reconsideration.updateMany({
    where: { reviewId, isAccepted: true, closedAt: null },
    data: { closedAt: new Date() },
  });
}
