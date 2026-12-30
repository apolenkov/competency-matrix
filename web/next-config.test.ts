import assert from "node:assert/strict";
import test from "node:test";

import { NEW_PASSWORD_PAGE } from "./contract/sign-in.ts";
import config from "./next.config.ts";

test("Next.js sends anti-framing, MIME-sniffing and referrer headers on every route", async () => {
  assert.equal(config.poweredByHeader, false);
  const rules = await config.headers?.();
  assert.ok(Array.isArray(rules));
  const globalIndex = rules.findIndex((rule) => rule.source === "/:path*");
  const passwordIndex = rules.findIndex((rule) => rule.source === NEW_PASSWORD_PAGE);
  assert.ok(globalIndex !== -1, "global security header rule is required");
  assert.ok(passwordIndex > globalIndex, "password-link rule must override global Referrer-Policy");
  const globalHeaders = new Map(rules[globalIndex]?.headers.map(({ key, value }) => [key, value]));
  assert.equal(globalHeaders.get("X-Frame-Options"), "DENY");
  assert.equal(globalHeaders.get("Content-Security-Policy"), "frame-ancestors 'none'");
  assert.equal(globalHeaders.get("X-Content-Type-Options"), "nosniff");
  assert.equal(globalHeaders.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(globalHeaders.get("Permissions-Policy"), "camera=(), microphone=(), geolocation=()");
  const passwordHeaders = new Map(
    rules[passwordIndex]?.headers.map(({ key, value }) => [key, value]),
  );
  assert.equal(passwordHeaders.get("Referrer-Policy"), "no-referrer");
});
