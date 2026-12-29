// What the application refuses to start with: the work mode never guesses.
import assert from "node:assert/strict";
import test from "node:test";

import { testProvider } from "./auth/saml.fixtures.ts";
import { readSettings } from "./settings.ts";

const APP_URL = "https://matrix.example.test";
const training = { NODE_ENV: "test", APP_MODE: "training" } as const;
const work = {
  NODE_ENV: "test",
  APP_MODE: "work",
  APP_URL,
  DATABASE_URL: "postgresql://db",
} as const;

function hostAt(address: string): string {
  return readSettings({ ...work, APP_URL: address }).appUrl.host;
}

test("the work mode starts without the sign-in through the company", () => {
  const { mode, saml } = readSettings(work);
  assert.equal(mode, "WORK");
  assert.equal(saml, undefined);
});

test("a sign-in through the company that is set up in part stops the start in both modes", () => {
  const { issuer, entryPoint } = testProvider().settings;
  for (const mode of [training, work]) {
    assert.throws(() => readSettings({ ...mode, SAML_ISSUER: issuer }), /go together/u);
    const two = { SAML_ISSUER: issuer, SAML_ENTRY_POINT: entryPoint };
    assert.throws(() => readSettings({ ...mode, ...two }), /go together/u);
  }
});

test("the work mode does not start without the address of the site", () => {
  // Compose passes a setting that nobody has filled in as an empty string.
  assert.throws(() => readSettings({ ...work, APP_URL: "" }), /APP_URL is required/u);
  assert.equal(readSettings(training).appUrl.href, "http://localhost:3514/");
});

test("the work mode sends passwords over https or inside this computer only", () => {
  assert.throws(() => hostAt(APP_URL.replace("https:", "http:")), /begin with https/u);
  assert.equal(hostAt("http://localhost:3514"), "localhost:3514");
});

test("the work mode does not start without its database, where the sign-ins are kept", () => {
  assert.throws(() => readSettings({ ...work, DATABASE_URL: "" }), /DATABASE_URL is required/u);
});

test("no proxy is trusted until their number is named", () => {
  assert.equal(readSettings(work).trustedProxies, 0);
  assert.equal(readSettings({ ...work, TRUSTED_PROXIES: "" }).trustedProxies, 0);
  assert.equal(readSettings({ ...work, TRUSTED_PROXIES: "2" }).trustedProxies, 2);
  for (const wrong of ["-1", "1.5", "all"]) {
    assert.throws(() => readSettings({ ...work, TRUSTED_PROXIES: wrong }), /TRUSTED_PROXIES/u);
  }
});
