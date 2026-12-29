import assert from "node:assert/strict";
import { after, test } from "node:test";

import { hashPassword } from "../../../server/auth/password.ts";
import { openRouteDatabase } from "../../../server/store/testing.fixtures.ts";
import { POST } from "./route.ts";

const ADDRESS = "http://localhost:3514";
const EMAIL = "known@example.test";
const RIGHT = "training-right-password";
const { client, close } = await openRouteDatabase({
  APP_MODE: "training",
  APP_URL: ADDRESS,
  TRUSTED_PROXIES: "1",
});
after(close);
await client.person.create({
  data: { name: "Known", email: EMAIL, passwordHash: await hashPassword(RIGHT) },
});

interface From {
  readonly origin?: string;
  readonly address?: string;
}

function send(
  email: string,
  password: string,
  { origin = ADDRESS, address = "198.51.100.7" }: From = {},
): Promise<Response> {
  const body = new URLSearchParams({ email, password });
  const headers = { origin, "x-forwarded-for": address };
  return POST(new Request(`${ADDRESS}/auth/password`, { method: "POST", headers, body }));
}

async function told(response: Response): Promise<unknown> {
  return [response.status, [...response.headers], await response.text()];
}

test("another site cannot sign a person in", async () => {
  const response = await send(EMAIL, RIGHT, { origin: "https://other.example.test" });
  assert.equal(response.status, 403);
  assert.equal(await client.signInTry.count(), 0);
});

test("a right password brings the same cookie as the sign-in through the company", async () => {
  const response = await send(EMAIL, RIGHT);
  assert.equal(response.status, 204);
  const cookie = response.headers.get("set-cookie") ?? "";
  assert.match(cookie, /^matrix_session=[-\w]{43}; Path=\/; HttpOnly; SameSite=Lax; /u);
});

test("the whole answer is the same for a known and an unknown address, before the pause and in it", async () => {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const known = await told(await send(EMAIL, "training-wrong"));
    const unknown = await told(await send("nobody@example.test", "training-wrong"));
    const status = attempt < 5 ? 401 : 429;
    assert.deepEqual(known, [status, [["cache-control", "no-store"]], ""]);
    assert.deepEqual(unknown, known);
  }
  const right = await send(EMAIL, RIGHT);
  assert.equal(right.status, 429);
});

test("five wrong passwords close the mail from wherever the header says they come", async () => {
  const email = "everywhere@example.test";
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = await send(email, "training-wrong", { address: `203.0.113.${attempt}` });
    assert.equal(response.status, attempt <= 5 ? 401 : 429);
  }
});
