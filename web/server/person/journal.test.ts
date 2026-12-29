// The journal of one person: what the tech lead, a blind administrator and an assessed administrator are not told.
import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "../../generated/client.ts";
import { journalView } from "../admin/journal.ts";
import { ratingsView } from "../admin/ratings-view.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  FILLING,
  LEAD,
  person,
  shortCourse,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { writeDecision, writeView } from "../store/journal.ts";
import { personCard } from "./card-view.ts";
import { leadPerson } from "./lead-view.ts";
import { myJournal } from "./my-card.ts";

const HIDDEN = /просмотр|оценка администратора|выдан итог|изменён доступ|Самооценка|удалено/u;

const wordsOf = (journal: readonly { readonly who: string; readonly what: string }[]): string[] =>
  journal.map(({ who, what }) => `${who}: ${what}`);

/**
The waiting person as an administrator who has been rated, looked at, issued a result, and has looked at others.
*/
async function busyPerson(client: PrismaClient): Promise<void> {
  const { reviewId } = await shortCourse(client);
  const api = callerOf(client, ADMIN);
  await api.openTalk({ reviewId });
  await api.issue({ reviewId });
  await ratingsView(client, ADMIN, reviewId);
  await api.setAdmin({ personId: WAITING, isAdmin: true, changesSeen: 0 });
  const [of, by] = [{ targetId: WAITING }, { actorId: WAITING }];
  await writeDecision(client, { actorId: ADMIN.personId, action: "RATE_AS_ADMIN", ...of });
  await writeDecision(client, { ...by, action: "VIEW_RATINGS", targetId: LEAD.personId });
  await writeDecision(client, { ...by, action: "RATE_AS_ADMIN", targetId: TALKING });
  await writeDecision(client, { ...by, action: "DELETE_ENTRY", subject: "навык" });
  await writeDecision(client, { actorId: ADMIN.personId, action: "CHANGE_TEAM", ...of });
}

test("the tech lead and a blind administrator hear of no look, no admin rating and no result", async (t) => {
  const client = await training(t);
  await busyPerson(client);
  const { journal } = await leadPerson(client, LEAD, WAITING);
  const { view } = await personCard(client, ADMIN_LEAD, WAITING);
  for (const lines of [wordsOf(journal), wordsOf(view.journal)]) {
    assert.ok(lines.some((line) => line.includes("изменена команда")));
    assert.deepEqual(
      lines.filter((line) => HIDDEN.test(line)),
      [],
    );
  }
  const { view: whole } = await personCard(client, ADMIN, WAITING);
  assert.ok(wordsOf(whole.journal).some((line) => line.includes("выдан итог")));
});

test("the own journal tells of the own corrections and never of another's", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);
  const skill = await client.rating.findFirstOrThrow({ where: { reviewId, side: "LEAD" } });
  const change = { reviewId, skillId: skill.skillId, fromValue: 1, toValue: 2, reason: "проба" };
  await client.ratingChange.create({
    data: { ...change, side: "SELF", actorId: WAITING },
  });
  await client.ratingChange.create({
    data: { ...change, side: "LEAD", actorId: LEAD.personId },
  });
  for (const viewer of [person(WAITING), LEAD]) {
    const lines = await myJournal(client, viewer);
    const corrected = lines.filter(({ what }) => what.startsWith("исправлена оценка"));
    assert.equal(corrected.length, 1);
  }
});

test("the journal of an administrator does not tell the assessed one who looked at them", async (t) => {
  const client = await training(t);
  await client.person.update({ where: { id: TALKING }, data: { isAdmin: true } });
  const review = await client.review.findFirstOrThrow({
    where: { personId: TALKING, period: { closedAt: null } },
  });
  await writeView(client, ADMIN.personId, review);
  await writeView(client, ADMIN.personId);
  const rated = { action: "RATE_AS_ADMIN", targetId: TALKING } as const;
  await writeDecision(client, { actorId: ADMIN.personId, ...rated });
  const seenBy = async (viewerId: string): Promise<string[]> => {
    const viewer = person(viewerId, { isAdmin: true });
    const { view } = await personCard(client, viewer, ADMIN.personId);
    return wordsOf(view.journal).filter((line) => /просмотр|оценка администратора/u.test(line));
  };
  assert.deepEqual(await seenBy(TALKING), []);
  const free = await client.person.create({ data: { name: "Второй админ", isAdmin: true } });
  const all = await seenBy(free.id);
  assert.equal(all.length, 3);
});

test("a card includes earlier assessments in the same order as the filtered journal", async (t) => {
  const client = await training(t);
  const { rows } = await journalView(client, ADMIN, { personId: FILLING });
  const { view } = await personCard(client, ADMIN, FILLING);
  assert.ok(rows.some(({ who }) => who === "Самооценка отправлена"));
  assert.deepEqual(
    view.journal,
    rows.map(({ id, who, what, at }) => ({ id, who, what, at })),
  );
});
