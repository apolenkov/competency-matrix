import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { required } from "../../../../src/logic/required.ts";
import { writePasswordLink } from "../../../server/auth/password-link.ts";
import { startSession } from "../../../server/auth/session.fixtures.ts";
import { whoIs } from "../../../server/auth/session.ts";
import { openRouteDatabase } from "../../../server/store/testing.fixtures.ts";
import { POST } from "./route.ts";

const ADDRESS = "http://localhost:3514";
const { client, close } = await openRouteDatabase({ APP_MODE: "training", APP_URL: ADDRESS });
after(close);
const { id } = await client.person.create({ data: { name: "New", email: "new@example.test" } });

async function newToken(): Promise<string> {
  const path = await client.$transaction((store) => writePasswordLink(store, id));
  return required(path.split("#", 2)[1]);
}

function send(
  fields: Record<string, string>,
  headers: Record<string, string> = {},
): Promise<Response> {
  const body = new URLSearchParams(fields);
  const sent = { method: "POST", headers: { origin: ADDRESS, ...headers }, body };
  return POST(new Request(`${ADDRESS}/auth/new-password`, sent));
}

/**
Only a saved password is answered with a word and a cookie.
*/
async function statusOf(fields: Record<string, string>, origin = ADDRESS): Promise<number> {
  const response = await send(fields, { origin });
  if (response.status === 200) return 200;
  assert.equal(await response.text(), "");
  assert.deepEqual(response.headers.getSetCookie(), []);
  return response.status;
}

test("the length is the only rule, and a wrong one leaves the link alive", async () => {
  const token = await newToken();
  for (const length of [0, 11, 129]) {
    assert.equal(await statusOf({ token, password: "я".repeat(length) }), 422);
  }
  assert.equal(await statusOf({ token }), 204);
  assert.equal(await statusOf({ token, password: "я".repeat(12) }), 200);
  assert.equal(await statusOf({ token: await newToken(), password: "я".repeat(128) }), 200);
});

test("a used, an expired and an unknown link get one answer", async () => {
  const password = "training-new-password";
  const used = await newToken();
  await statusOf({ token: used, password });
  assert.deepEqual(
    [await statusOf({ token: used }), await statusOf({ token: used, password })],
    [410, 410],
  );
  const expired = await newToken();
  await client.passwordLink.updateMany({ data: { expiresAt: new Date(0) } });
  assert.equal(await statusOf({ token: expired, password }), 410);
  assert.equal(await statusOf({ token: "unknown", password }), 410);
  assert.equal(await statusOf({}), 410);
});

test("a saved password ends the session of this browser, whoever it belongs to, and no other", async () => {
  const other = await client.person.create({ data: { name: "Other" } });
  const [here, elsewhere] = [
    await startSession(client, other.id),
    await startSession(client, other.id),
  ];
  const cookie = `theme=dark; matrix_session=${here}`;
  const token = await newToken();
  const password = "training-new-password";
  const refused = await send({ token, password: "short" }, { cookie });
  assert.equal(refused.status, 422);
  assert.notEqual(await whoIs(client, here), null, "nothing is saved yet");
  const saved = await send({ token, password }, { cookie });
  assert.equal(await saved.text(), "new@example.test");
  assert.deepEqual(saved.headers.getSetCookie(), [
    "matrix_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
  ]);
  assert.equal(await whoIs(client, here), null);
  const stays = await whoIs(client, elsewhere);
  assert.equal(stays?.name, "Other");
});

test("a session that cannot be ended takes everything back, and the same link works again", async () => {
  const other = await client.person.create({ data: { name: "Another" } });
  const here = await startSession(client, other.id);
  const cookie = `matrix_session=${here}`;
  const token = await newToken();
  const before = await client.person.findUniqueOrThrow({ where: { id } });
  const wanted = { token, password: randomUUID() };
  await client.$executeRaw`CREATE TRIGGER "kept" BEFORE DELETE ON "Session" FOR EACH ROW EXECUTE FUNCTION "refuse_change"()`;
  await assert.rejects(send(wanted, { cookie }));
  await client.$executeRaw`DROP TRIGGER "kept" ON "Session"`;
  const after_ = await client.person.findUniqueOrThrow({ where: { id } });
  assert.equal(after_.passwordHash, before.passwordHash);
  assert.notEqual(await whoIs(client, here), null);
  assert.equal(await statusOf({ token }), 204, "the link is not used up");
  const saved = await send(wanted, { cookie });
  assert.equal(saved.status, 200);
  assert.equal(await whoIs(client, here), null);
});

test("another site cannot use a link", async () => {
  const token = await newToken();
  assert.equal(await statusOf({ token }, "https://other.example.test"), 403);
});
