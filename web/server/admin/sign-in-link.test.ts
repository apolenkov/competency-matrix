// The administrator gives a one-time link to name a password.
import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { isLinkOpen } from "../auth/password-link.ts";
import { personJournal } from "../person/journal.ts";
import { ADMIN, person, refusal, TALKING, training } from "../review/blind.fixtures.ts";

function tokenOf(path: string): string {
  assert.match(path, /^\/sign-in\/password#[-\w]{43}$/u);
  return required(path.split("#", 2)[1]);
}

test("the journal tells who gave the link to whom and never the token", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const token = tokenOf(await api.createSignInLink({ personId: TALKING }));
  assert.ok(await isLinkOpen(client, token));
  const where = { action: "SIGN_IN_LINK" } as const;
  const [event, ...others] = await client.auditEvent.findMany({ where });
  assert.equal(others.length, 0);
  assert.equal(event?.actorId, ADMIN.personId);
  assert.equal(event.targetId, TALKING);
  const { name } = await client.person.findUniqueOrThrow({ where: { id: TALKING } });
  const lines = await api.journal({ action: "создана ссылка для входа" });
  assert.deepEqual(
    lines.map(({ what }) => what),
    [`создана ссылка для входа: ${name}`],
  );
  const own = await personJournal(client, { personId: TALKING, reviewId: null, scope: "own" });
  assert.ok(own.every(({ what }) => !what.startsWith("создана ссылка для входа")));
  assert.ok(!JSON.stringify([event, lines, own]).includes(token));
});

test("a new link ends the one given before, and one's own link may be made too", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const old = tokenOf(await api.createSignInLink({ personId: ADMIN.personId }));
  const fresh = tokenOf(await api.createSignInLink({ personId: ADMIN.personId }));
  assert.equal(await isLinkOpen(client, old), false);
  assert.ok(await isLinkOpen(client, fresh));
});

test("there is no link without an address of the mail or for a person who has left", async (t) => {
  const client = await training(t);
  const ask = (): Promise<string> =>
    callerOf(client, ADMIN).createSignInLink({ personId: TALKING });
  await client.person.update({ where: { id: TALKING }, data: { email: null } });
  assert.match(await refusal(ask()), /^Сначала заполните почту человека/u);
  const left = { email: "left@example.test", deletedAt: new Date() };
  await client.person.update({ where: { id: TALKING }, data: left });
  assert.equal(await refusal(ask()), "Такого человека нет среди действующих");
  assert.equal(await client.passwordLink.count(), 0);
});

test("whoever has just lost the rights gives no link", async (t) => {
  const client = await training(t);
  // The request was read while the rights still stood.
  const former = { ...person(TALKING), isAdmin: true };
  const ask = callerOf(client, former).createSignInLink({ personId: ADMIN.personId });
  assert.equal(await refusal(ask), "Это доступно только администратору");
});
