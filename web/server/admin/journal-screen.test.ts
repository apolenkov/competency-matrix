// The journal screen: what the filters offer and find, and what a tech lead with admin rights never hears.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { personCard } from "../person/card-view.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  LEAD,
  rateAs,
  reviewOf,
  shortCourse,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { journalView } from "./journal.ts";
import { filterOf } from "./journal-filter.ts";

const MANY = 101;
const BY_ADMIN = "оценка администратора";
const RECALLED = "Самооценка отозвана";
const LATER = new Date(Date.now() + 60_000);

type Client = Awaited<ReturnType<typeof training>>;

async function seenByLead(client: Client): Promise<string> {
  const { view } = await personCard(client, ADMIN_LEAD, WAITING);
  return JSON.stringify([
    view.journal,
    await journalView(client, ADMIN_LEAD, {}),
    await journalView(client, ADMIN_LEAD, { personId: WAITING }),
    await journalView(client, ADMIN_LEAD, { action: BY_ADMIN }),
  ]);
}

test("a tech lead who has answered every skill still hears nothing of another administrator's rating", async (t) => {
  const client = await training(t);
  const { reviewId, main, rest } = await shortCourse(client);
  await rateAs(client, reviewId, rest);
  await callerOf(client, LEAD).send({ reviewId, skillIds: rest });
  const before = await seenByLead(client);
  assert.match(before, /Самооценка отправлена","whoId":null,"what":"Ольга Ключева/u, "not blind");

  const api = callerOf(client, ADMIN);
  const skillIds = main.slice(0, 2);
  await api.adminSave({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 3 })) });
  await api.adminSend({ reviewId, skillIds });
  assert.equal(await seenByLead(client), before);

  const author = await journalView(client, ADMIN, { action: BY_ADMIN });
  assert.ok(author.actions.includes(BY_ADMIN));
  assert.equal(author.rows.length, 1);
  const { view } = await personCard(client, ADMIN, WAITING);
  assert.ok(view.journal.some(({ what }) => what.startsWith(BY_ADMIN)));
});

test("a tech lead with admin rights finds the rating they have sent as an administrator", async (t) => {
  const client = await training(t);
  const { reviewId } = await shortCourse(client);
  const about = { reviewId, targetId: WAITING, subject: "2 навыка" };
  const event = { actorId: ADMIN_LEAD.personId, action: "RATE_AS_ADMIN" as const, ...about };
  await client.auditEvent.create({ data: event });
  const { rows } = await journalView(client, ADMIN_LEAD, { action: BY_ADMIN });
  assert.equal(rows.length, 1);
});

test("the filters offer the people and the actions of the whole history", async (t) => {
  const client = await training(t);
  const own = await reviewOf(client, WAITING);
  // Historical events remain filterable after switching to live self-assessments.
  await client.sending.create({
    data: {
      reviewId: own,
      authorId: WAITING,
      side: "SELF",
      kind: "RECALLED",
      skills: 1,
      at: new Date(),
    },
  });
  const reviewId = await reviewOf(client, TALKING);
  const sending = { reviewId, authorId: TALKING, side: "SELF", kind: "SENT", skills: 1 } as const;
  await client.sending.createMany({
    data: Array.from({ length: MANY }, () => ({ ...sending, at: LATER })),
  });

  const first = await journalView(client, ADMIN, filterOf({}));
  assert.ok(first.rows.every(({ persons }) => !persons.includes(WAITING)));
  assert.ok(first.actions.includes(RECALLED));
  const { id } = required(first.people.find(({ name }) => name === "Ольга Ключева"));
  const found = await journalView(client, ADMIN, filterOf({ person: id, action: RECALLED }));
  assert.equal(found.rows.length, 1);
  assert.deepEqual([found.people, found.actions], [first.people, first.actions]);
});

test("the filters offer nobody and nothing the journal keeps silent about", async (t) => {
  const client = await training(t);
  await client.auditEvent.create({ data: { actorId: ADMIN.personId, action: "SIGN_IN" } });
  const { actions } = await journalView(client, ADMIN, {});
  assert.ok(!actions.includes("вход"));
  const { people } = await journalView(client, ADMIN_LEAD, {});
  assert.ok(people.every(({ id }) => id !== WAITING));
});

test("a hundred looks do not push a change out of the actions only", async (t) => {
  const client = await training(t);
  await callerOf(client, ADMIN).saveEntry({ kind: "grade", name: "Первый" });
  const reviewId = await reviewOf(client, TALKING);
  const look = { actorId: ADMIN.personId, action: "VIEW_RATINGS" as const, at: LATER };
  await client.auditEvent.createMany({
    data: Array.from({ length: MANY }, () => ({ ...look, reviewId, targetId: TALKING })),
  });
  const { rows } = await journalView(client, ADMIN, filterOf({ actions: "1" }));
  assert.ok(rows.some(({ action }) => action === "изменён справочник"));
  assert.ok(rows.every(({ isView }) => !isView));
});
