// What Next.js runs once at the start, before the first request is answered.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, test } from "node:test";

import { register } from "./instrumentation.ts";
import { clientAddress } from "./server/auth/client-address.ts";
import { prepareWork } from "./server/setup/work.ts";
import { openRouteDatabase } from "./server/store/testing.fixtures.ts";

const EMAIL = "first@example.test";
const { client, close } = await openRouteDatabase({
  APP_MODE: "work",
  APP_URL: "http://localhost:3514",
  DATABASE_URL: "postgresql://unused",
  NEXT_RUNTIME: "nodejs",
});
after(close);
await prepareWork(client, EMAIL);

test("the start makes the address of the connection known to the sign-in", async (t) => {
  await register();
  const server = createServer((incoming, response) => {
    const headers = { "x-forwarded-for": String(incoming.headers["x-forwarded-for"]) };
    response.end(clientAddress(new Request("http://localhost:3514/", { headers }), 0));
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address !== null && typeof address === "object");
  const answer = await fetch(`http://127.0.0.1:${String(address.port)}/`);
  assert.equal(await answer.text(), "127.0.0.1");
});

test("the work mode does not start when no administrator can sign in", async () => {
  await client.person.updateMany({ data: { email: null } });
  await assert.rejects(register(), /No administrator can sign in/u);
  await client.person.updateMany({ data: { email: EMAIL, isActive: false } });
  await assert.rejects(register(), /No administrator can sign in/u);
});
