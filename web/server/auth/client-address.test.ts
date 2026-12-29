import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";

import { clientAddress, markConnectionAddress } from "./client-address.ts";

function addressOf(trustedProxies: number, list?: string): string {
  const headers = new Headers(list === undefined ? {} : { "x-forwarded-for": list });
  const request = new Request("http://localhost:3514/auth/password", { headers });
  return clientAddress(request, trustedProxies);
}

test("only the address added by the farthest proxy of ours is believed", () => {
  const list = "203.0.113.1, 203.0.113.2, 198.51.100.7";
  assert.equal(addressOf(1, list), "198.51.100.7");
  assert.equal(addressOf(2, list), "203.0.113.2");
});

test("one network of IPv6 is one place, however its address is written", () => {
  const place = "2001:db8:0:7::/64";
  for (const address of ["2001:db8:0:7::1", "2001:DB8:0:7:ffff:1:2:3", "2001:0db8:0000:0007::9"]) {
    assert.equal(addressOf(1, address), place);
  }
  assert.equal(addressOf(1, "2001:db8:0:8::1"), "2001:db8:0:8::/64");
  assert.equal(addressOf(1, "::1"), "0:0:0:0::/64");
  assert.equal(addressOf(1, "fe80::1%en0"), "fe80:0:0:0::/64");
});

test("an IPv4 address inside IPv6 is that very IPv4 address", () => {
  for (const address of ["::ffff:198.51.100.7", "::FFFF:c633:6407", "0:0:0:0:0:ffff:c633:6407"]) {
    assert.equal(addressOf(1, address), "198.51.100.7");
  }
});

test("what is not an address counts as one unknown place", () => {
  for (const list of [undefined, "", "198.51.100.7, new-place-each-time"]) {
    assert.equal(addressOf(1, list), "unknown");
  }
  assert.equal(addressOf(2, "198.51.100.7"), "unknown", "a request past one of the proxies");
});

test("without proxies the word of the client is worth nothing, before the mark and after it", async (t) => {
  assert.equal(addressOf(0, "198.51.100.7"), "unknown", "a request of the first moment");
  markConnectionAddress();
  assert.equal(addressOf(0, "198.51.100.7"), "unknown");
  assert.equal(addressOf(0, "guessed-mark 198.51.100.7"), "unknown");
  const server = createServer((request, response) => {
    const { dnt, "x-forwarded-for": list } = request.headers;
    const seen = addressOf(0, String(list));
    response.end(JSON.stringify([seen, dnt]));
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address !== null && typeof address === "object");
  const headers = { "x-forwarded-for": "198.51.100.7", dnt: "1" };
  const answer = await fetch(`http://127.0.0.1:${String(address.port)}/`, { headers });
  assert.deepEqual(await answer.json(), ["127.0.0.1", "1"]);
});
