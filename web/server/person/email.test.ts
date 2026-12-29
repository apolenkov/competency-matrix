// The address a person signs in by: the administrator alone changes it, the person reads their own.
import assert from "node:assert/strict";
import test from "node:test";

import type { PersonEdit } from "../../contract/person.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { isLinkOpen } from "../auth/password-link.ts";
import {
  ADMIN,
  FILLING,
  LEAD,
  person,
  refusal,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";

const NOT_ADMIN = "Это доступно только администратору";
const NEW = "new-address@example.test";

function editOf(personId: string, email?: string): PersonEdit {
  const empty = { jobTitleId: null, gradeId: null, teamId: null, manualRole: null };
  return { personId, name: "Человек", ...empty, ...(email !== undefined && { email }) };
}

async function emailOf(api: ReturnType<typeof callerOf>, personId: string): Promise<string | null> {
  const { email } = await api.personView({ personId });
  return email;
}

test("the administrator changes the address, and it is kept in lower case", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  await api.savePerson(editOf(FILLING, "  New-Address@Example.test "));
  assert.equal(await emailOf(api, FILLING), NEW);
  await api.savePerson(editOf(FILLING));
  assert.equal(await emailOf(api, FILLING), NEW, "absent keeps it");
  await api.savePerson(editOf(FILLING, ""));
  assert.equal(await emailOf(api, FILLING), null);
});

test("the journal tells of the change and never the address", async (t) => {
  const client = await training(t);
  const before = await client.person.findUniqueOrThrow({ where: { id: FILLING } });
  const api = callerOf(client, ADMIN);
  await api.savePerson({ ...editOf(FILLING, NEW), name: before.name });
  const view = await api.personView({ personId: FILLING });
  const journal = [
    await client.auditEvent.findMany(),
    await api.journal({}),
    view.journal,
    await callerOf(client, person(FILLING)).myJournal(),
  ];
  const text = JSON.stringify(journal);
  assert.ok(text.includes("почта изменена"));
  for (const address of [NEW, before.email ?? ""]) assert.ok(!text.includes(address));
});

test("an address that is broken or belongs to somebody is refused and nothing is saved", async (t) => {
  const client = await training(t);
  const { email } = await client.person.findUniqueOrThrow({ where: { id: WAITING } });
  await client.person.update({
    where: { id: TALKING },
    data: { email: "gone@example.test", deletedAt: new Date() },
  });
  const cases = [
    ["not an address", /^Почта написана с ошибкой$/u],
    [`${"a".repeat(250)}@example.test`, /^Почта написана с ошибкой$/u],
    [(email ?? "").toUpperCase(), /^Эта почта уже есть у другого человека$/u],
    ["gone@example.test", /^Эта почта у человека, которого убрали из матрицы/u],
  ] as const;
  const before = await client.person.findUniqueOrThrow({ where: { id: FILLING } });
  for (const [typed, problem] of cases) {
    const save = callerOf(client, ADMIN).savePerson(editOf(FILLING, typed));
    assert.match(await refusal(save), problem);
  }
  assert.deepEqual(await client.person.findUniqueOrThrow({ where: { id: FILLING } }), before);
});

test("the person reads their own address and does not change it", async (t) => {
  const client = await training(t);
  const { email } = await client.person.findUniqueOrThrow({ where: { id: WAITING } });
  const own = callerOf(client, person(WAITING));
  const card = await own.myCard();
  assert.equal(card.email, email);
  const save = own.savePerson(editOf(WAITING, NEW));
  assert.equal(await refusal(save), NOT_ADMIN);
  assert.equal(await refusal(own.personView({ personId: FILLING })), NOT_ADMIN);
});

test("a lead neither changes nor reads the address of their person", async (t) => {
  const client = await training(t);
  const { email } = await client.person.findUniqueOrThrow({ where: { id: WAITING } });
  const lead = callerOf(client, LEAD);
  const save = lead.savePerson(editOf(WAITING, NEW));
  assert.equal(await refusal(save), NOT_ADMIN);
  assert.equal(await refusal(lead.personView({ personId: WAITING })), NOT_ADMIN);
  const seen = JSON.stringify(await lead.leadPerson({ personId: WAITING }));
  assert.ok(!seen.includes(email ?? "@"));
});

test("a changed or erased address closes the link given before, another change does not", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const isOpenAfter = async (email?: string): Promise<boolean> => {
    const path = await api.createSignInLink({ personId: FILLING });
    await api.savePerson({ ...editOf(FILLING, email), name: `Человек ${email ?? "прежний"}` });
    return isLinkOpen(client, path.split("#", 2)[1] ?? "");
  };
  assert.equal(await isOpenAfter(), true);
  assert.equal(await isOpenAfter(NEW), false);
  assert.equal(await isOpenAfter(""), false);
});

test("whoever has just lost the rights changes no address", async (t) => {
  const client = await training(t);
  // The request was read while the rights still stood.
  const former = callerOf(client, person(TALKING, { isAdmin: true }));
  const save = former.savePerson(editOf(FILLING, NEW));
  assert.equal(await refusal(save), NOT_ADMIN);
});
