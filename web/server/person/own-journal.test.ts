// The journal of the author keeps every sending in sight, and reads no more than its lines need.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { journalEntries } from "../admin/journal.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  LEAD,
  person,
  shortCourse,
  talked,
  TALKING,
  training,
  WAITING,
  watched,
} from "../review/blind.fixtures.ts";
import { selfSheet } from "../review/sheets.ts";
import { deletePerson } from "../trash/delete-person.ts";
import { personCard } from "./card-view.ts";
import { leadPerson } from "./lead-view.ts";
import { myJournal } from "./my-card.ts";

const EMPLOYEE = person(WAITING);
const MANY = 101;
const SELF_SENT = "Самооценка отправлена";

type Client = Awaited<ReturnType<typeof training>>;
type Journal = readonly { readonly who: string; readonly what: string }[];

const wordsOf = (journal: Journal): string[] => journal.map(({ who, what }) => `${who}: ${what}`);

const isAbout = ({ who, what }: Journal[number]): boolean =>
  `${who} ${what}`.includes("Ольга Ключева");

test("a hundred sign-ins do not push a sending out of the own journal", async (t) => {
  const client = await training(t);
  const sent = async (): Promise<string[]> =>
    wordsOf(await myJournal(client, EMPLOYEE)).filter((line) => line.startsWith(SELF_SENT));
  const before = await sent();
  assert.ok(before.length > 0);
  const data = Array.from({ length: MANY }, () => ({
    actorId: WAITING,
    action: "SIGN_IN" as const,
  }));
  await client.auditEvent.createMany({ data });
  assert.deepEqual(await sent(), before);
  const lines = wordsOf(await myJournal(client, EMPLOYEE));
  assert.equal(lines.filter((line) => line.endsWith(": вход")).length, 50);
});

test("the filters of the common journal look further than its latest entries", async (t) => {
  const client = await training(t);
  const review = await client.review.findFirstOrThrow({
    where: { personId: TALKING, period: { closedAt: null } },
  });
  const about = { actorId: ADMIN.personId, action: "CHANGE_ROLE" as const };
  await client.auditEvent.create({ data: { ...about, targetId: WAITING } });
  const later = { at: new Date(Date.now() + 60_000) };
  const event = { ...about, ...later, targetId: TALKING };
  await client.auditEvent.createMany({ data: Array.from({ length: MANY }, () => event) });
  const sending = { reviewId: review.id, authorId: TALKING, skills: 1, ...later } as const;
  await client.sending.createMany({
    data: Array.from({ length: MANY }, () => ({ ...sending, side: "SELF", kind: "SENT" }) as const),
  });
  const whole = await journalEntries(client, ADMIN, {});
  assert.ok(whole.every((entry) => !isAbout(entry)));
  for (const action of [SELF_SENT, "изменена роль"]) {
    const found = await journalEntries(client, ADMIN, { personId: WAITING, action });
    assert.ok(found.length > 0, action);
    assert.ok(found.every((entry) => isAbout(entry)));
  }
});

/**
What the assessed person, their tech lead and a blind administrator find in every journal open to them.
*/
async function seenByParties(client: Client): Promise<string> {
  const { view } = await personCard(client, ADMIN_LEAD, WAITING);
  return JSON.stringify([
    await myJournal(client, EMPLOYEE),
    await myJournal(client, LEAD),
    await leadPerson(client, LEAD, WAITING),
    view.journal,
    await journalEntries(client, ADMIN_LEAD, {}),
  ]);
}

test("the author alone among the parties reads of the administrator's draft and sending", async (t) => {
  const client = await training(t);
  const { reviewId, main } = await shortCourse(client);
  const skillIds = main.slice(0, 2);
  const api = callerOf(client, ADMIN);
  const own = async (): Promise<string[]> => {
    const lines = wordsOf(await myJournal(client, ADMIN));
    return lines.filter((line) => /черновик|оценка администратора/u.test(line));
  };
  const before = await seenByParties(client);
  await api.adminSave({ reviewId, ratings: skillIds.map((skillId) => ({ skillId, value: 3 })) });
  const draft = "Нина Полевая: черновик: изменено 2 навыка, Ольга Ключева";
  assert.deepEqual(await own(), [draft]);
  await api.adminSend({ reviewId, skillIds });
  const sent = "Нина Полевая: оценка администратора: Ольга Ключева, 2 навыка";
  assert.deepEqual(await own(), [sent, draft]);
  const skillId = required(skillIds[0]);
  await api.adminSave({ reviewId, ratings: [{ skillId, value: 2 }] });
  const second = "Нина Полевая: черновик: изменено 1 навык, Ольга Ключева";
  assert.deepEqual(await own(), [second, sent, draft]);
  assert.equal(await seenByParties(client), before);
  assert.ok(wordsOf(await journalEntries(client, ADMIN, {})).includes(sent));
});

test("the card asks for neither the marks and the reasons nor the content of a result", async (t) => {
  const client = await training(t);
  await talked(client);
  const spy = watched(client);
  await personCard(spy.client, ADMIN, TALKING);
  const selectOf = (model: string): unknown => {
    const call = required(spy.calls.find((one) => one.model === model));
    return (call.args as { readonly select?: unknown }).select;
  };
  assert.deepEqual(selectOf("RatingChange"), {
    id: true,
    reviewId: true,
    skillId: true,
    actorId: true,
    at: true,
  });
  assert.deepEqual(selectOf("IssuedResult"), {
    id: true,
    reviewId: true,
    issuedById: true,
    issuedAt: true,
  });
});

/**
The same database that writes down how each transaction is isolated.
*/
function isolationOf(client: Client): {
  readonly client: Client;
  readonly levels: unknown[];
} {
  const levels: unknown[] = [];
  const transaction = (work: never, options?: { readonly isolationLevel?: "RepeatableRead" }) => {
    levels.push(options?.isolationLevel);
    return client.$transaction(work, options);
  };
  const seen = new Proxy(client, {
    get: (target, key) =>
      key === "$transaction" ? transaction : (Reflect.get(target, key) as unknown),
  });
  return { client: seen, levels };
}

test("a journal takes the rights and the lines from one moment", async (t) => {
  const spy = isolationOf(await training(t));
  const readings: readonly ((client: Client) => Promise<unknown>)[] = [
    (client) => journalEntries(client, ADMIN, {}),
    (client) => personCard(client, ADMIN, WAITING),
    (client) => leadPerson(client, LEAD, WAITING),
    (client) => myJournal(client, EMPLOYEE),
  ];
  for (const read of readings) await read(spy.client);
  assert.deepEqual(
    spy.levels,
    readings.map(() => "RepeatableRead"),
  );
});

test("a removed person keeps every line and finds them after the return", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const mine = async (): Promise<unknown> => {
    const sheet = await selfSheet(client, EMPLOYEE);
    return [await myJournal(client, EMPLOYEE), sheet?.sends];
  };
  const common = async (): Promise<string[]> =>
    wordsOf(await journalEntries(client, ADMIN, { personId: WAITING }));
  const [own, seen] = [await mine(), await common()];
  await deletePerson(client, ADMIN, WAITING);
  assert.deepEqual(await common(), seen);
  const { id: trashId } = await client.trash.findFirstOrThrow({ where: { refId: WAITING } });
  await api.restore({ trashId });
  assert.deepEqual(await mine(), own);
  assert.deepEqual(await common(), seen);
});
