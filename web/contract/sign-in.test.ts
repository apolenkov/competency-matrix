import assert from "node:assert/strict";
import test from "node:test";

import { mailFragment, mailIn } from "./sign-in.ts";

test("the address comes back from the fragment as it was", () => {
  for (const mail of [
    "person@example.test",
    "first+second@example.test",
    "o'neil&co@example.test",
  ]) {
    assert.equal(mailIn(mailFragment(mail)), mail);
  }
  assert.equal(mailFragment(""), "");
});

test("any other fragment brings nothing", () => {
  const long = `#mail=${"x".repeat(250)}@example.test`;
  const others = [
    "",
    "#",
    "#help",
    "#person@example.test",
    "#mail=",
    "#mail=help",
    "#mail=a%20b@c",
    long,
  ];
  for (const fragment of others) assert.equal(mailIn(fragment), "", fragment);
});
