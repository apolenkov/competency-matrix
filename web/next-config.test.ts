import assert from "node:assert/strict";
import test from "node:test";

import { NEW_PASSWORD_PAGE } from "./contract/sign-in.ts";
import config from "./next.config.ts";

test("the default header rule covers every route", async () => {
  const rules = await config.headers?.();
  assert.ok(rules);
  assert.equal(rules[0]?.source, "/:path*");
  assert.deepEqual(Object.fromEntries(rules[0].headers.map(({ key, value }) => [key, value])), {
    "Content-Security-Policy": "frame-ancestors 'none'",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
});

test("the password page has the last word on the referrer policy", async () => {
  const rules = await config.headers?.();
  assert.deepEqual(rules?.at(-1), {
    source: NEW_PASSWORD_PAGE,
    headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
  });
});
