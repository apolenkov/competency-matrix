import assert from "node:assert/strict";
import test from "node:test";

import { afterSignIn, isBehindSignIn, openedPath, returnPath, withReturn } from "./return-path.ts";

test("a page of the application is returned whole, the filters with it", () => {
  const pages = [
    "/admin",
    "/admin/people",
    "/admin/people?lead=viktor-ozerov&person=olga-klyucheva",
    "/admin/people?find=%D0%98%D0%B2%D0%B0%D0%BD&back=%2Fadmin",
    "/group/cm1abc_9-x/rating",
    `/admin?${"a".repeat(493)}`,
  ];
  for (const page of pages) assert.equal(returnPath(page), page);
});

test("nothing leads out of the application", () => {
  const foreign = [
    "//evil.example.test",
    "///evil.example.test",
    "/admin//evil.example.test",
    String.raw`/\evil.example.test`,
    String.raw`\\evil.example.test`,
    "https://evil.example.test",
    "https://evil.example.test/admin",
    "javascript:alert(1)",
    "evil.example.test",
    "/%2Fevil.example.test",
    "/%2f%2fevil.example.test",
    "%2F%2Fevil.example.test",
    "/%5Cevil.example.test",
    "/%252Fevil.example.test",
    "/@evil.example.test",
    String.raw`/admin?a=\evil`,
  ];
  for (const address of foreign) assert.equal(returnPath(address), "/", address);
});

test("line breaks and other control signs are refused, escaped or not", () => {
  const nullCharacter = "\u{0}";
  const broken = [
    "/admin\nSet-Cookie: a=b",
    "/admin\r\n",
    "\t/admin",
    "/admin?a=\n",
    "/admin?a=%0d%0aLocation:x",
    "/admin?a=%250A",
    "/admin%0A",
    `/admin?a=${nullCharacter}`,
    "/admin?a=b c",
  ];
  for (const address of broken) assert.equal(returnPath(address), "/", JSON.stringify(address));
});

test("the way in and out and the calls are no pages, however they are written", () => {
  const closed = [
    "/auth",
    "/auth/sign-out",
    "/api/trpc/save",
    "/sign-in",
    "/sign-in?from=/admin",
    "/sign-in/password",
    "/SIGN-IN",
    "/_next/static/a.js",
    "/admin/../auth/sign-out",
    "/./auth/sign-out",
    "/admin/..",
  ];
  for (const address of closed) assert.equal(returnPath(address), "/", address);
});

test("an address over 500 signs and what is no text are refused", () => {
  assert.equal(returnPath(`/admin?${"a".repeat(494)}`), "/");
  for (const value of [undefined, null, 1, ["/admin"], {}, ""]) {
    assert.equal(returnPath(value), "/");
  }
});

test("the page travels in one parameter and stays whole there", () => {
  const page = "/admin/people?lead=a&person=b%20c";
  const address = withReturn("/sign-in?problem=failed", page);
  const { searchParams } = new URL(address, "http://localhost");
  assert.deepEqual(
    [...searchParams],
    [
      ["problem", "failed"],
      ["from", page],
    ],
  );
  assert.equal(withReturn("/sign-in", "//evil.example.test"), "/sign-in");
  assert.equal(afterSignIn(page), withReturn("/sign-in", page));
  assert.equal(afterSignIn("//evil.example.test"), "/");
});

test("the mark of Next.js is not a part of the opened address", () => {
  assert.equal(openedPath("/admin", ""), "/admin");
  assert.equal(openedPath("/admin", "?_rsc=1x2"), "/admin");
  assert.equal(openedPath("/admin", "?lead=a%20b&_rsc=1x2&person=c"), "/admin?lead=a%20b&person=c");
});

test("the sections ask for a sign-in, the sign-in itself and the start page do not", () => {
  for (const page of ["/admin", "/admin/person/anna", "/group", "/my/rating"])
    assert.ok(isBehindSignIn(page), page);
  for (const page of ["/", "/sign-in", "/sign-in/password", "/mystery", "/administer"])
    assert.ok(!isBehindSignIn(page), page);
});
