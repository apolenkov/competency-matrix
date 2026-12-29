/**
After the issue: the employee asks to look at a skill again, the host of the talk answers.
*/
import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { Refusal, refuseIf } from "../refusal.ts";
import { addRequest, readRequests, writeAnswer } from "../store/requests.ts";
import { type IssuedCopy, lastResult } from "../store/results.ts";
import { asHost, isEmployee, onReview, type Target, type Work } from "./work.ts";

export const NOT_ISSUED = "Итог ещё не выдан";

async function issuedCopy({ store, review }: Work): Promise<IssuedCopy> {
  const last = await lastResult(store, review.row.id);
  if (last === null) throw new Refusal(NOT_ISSUED);
  return last;
}

export function ask(
  client: PrismaClient,
  target: Target,
  request: { readonly skillId: string; readonly example: string },
): Promise<void> {
  const { reviewId } = target;
  const { skillId } = request;
  const example = request.example.trim();
  return onReview(client, { ...target, allowed: isEmployee }, async (work) => {
    const { content } = await issuedCopy(work);
    refuseIf(
      content.skills.every(({ id }) => id !== skillId),
      "Этого навыка нет в вашем итоге",
    );
    refuseIf(example === "", "Приложите пример из работы");
    const requests = await readRequests(work.store, reviewId);
    // A request of the administrator to the tech lead is not the employee's to know of.
    const own = requests.filter((row) => !row.byAdmin);
    const isOpen = own.some((row) => row.skillId === skillId && row.closedAt === null);
    refuseIf(isOpen, "По этому навыку просьба уже есть");
    await addRequest(work.store, { reviewId, skillId, example });
  });
}

export function answer(
  client: PrismaClient,
  target: Target & { readonly requestId: string },
  { isAccepted, reply }: { readonly isAccepted: boolean; readonly reply: string },
): Promise<void> {
  const { requestId, ...review } = target;
  const text = reply.trim();
  return asHost(client, review, async ({ store }) => {
    const requests = await readRequests(store, target.reviewId);
    const request = requests.find(({ id, byAdmin }) => id === requestId && !byAdmin);
    refuseIf(request === undefined, "Такой просьбы нет");
    refuseIf(required(request).isAccepted !== null, "На эту просьбу уже ответили");
    refuseIf(!isAccepted && text === "", "Объясните, почему отказываете");
    await writeAnswer(store, requestId, { isAccepted, reply: text });
  });
}
