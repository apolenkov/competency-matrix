// After the sign-in: the asked page for those who may open it, the usual one for everybody else.
import assert from "node:assert/strict";
import test from "node:test";

import {
  ADMIN,
  ADMIN_LEAD,
  LEAD,
  person,
  reviewOf,
  TALKING,
  training,
  WAITING,
} from "../review/blind.fixtures.ts";
import { landingPage } from "./landing-page.ts";

/**
Nobody checks this one.
*/
const STRANGER = "pavel-roshchin";

test("an administrator returns to the asked page with its filters", async (t) => {
  const client = await training(t);
  const page = `/admin/people?lead=${LEAD.personId}&person=${WAITING}`;
  assert.equal(await landingPage(client, ADMIN, page), page);
  const rate = `/admin/person/${WAITING}/rate`;
  assert.equal(await landingPage(client, ADMIN, rate), rate);
});

test("a page of the administrator leads everybody else to their own start", async (t) => {
  const client = await training(t);
  for (const page of ["/admin", "/admin/people", `/admin/person/${WAITING}/rate`]) {
    assert.equal(await landingPage(client, LEAD, page), "/group");
    assert.equal(await landingPage(client, person(TALKING), page), "/my/rating");
  }
});

test("a tech lead returns to the people they check and to no others", async (t) => {
  const client = await training(t);
  const own = await reviewOf(client, WAITING);
  const other = await reviewOf(client, STRANGER);
  const open = ["/group", `/group/${own}/rating`, `/group/person/${WAITING}`, "/my/card"];
  for (const page of open) assert.equal(await landingPage(client, LEAD, page), page);
  const closed = [`/group/${other}/rating`, `/group/person/${STRANGER}`, "/group/none/rating"];
  for (const page of closed) assert.equal(await landingPage(client, LEAD, page), "/group");
});

test("an employee returns to their own pages alone", async (t) => {
  const client = await training(t);
  const viewer = person(TALKING);
  const own = await reviewOf(client, TALKING);
  assert.equal(await landingPage(client, viewer, "/my/journal"), "/my/journal");
  for (const page of ["/group", `/group/${own}/rating`]) {
    assert.equal(await landingPage(client, viewer, page), "/my/rating");
  }
});

test("an administrator does not land on the refusal to rate themselves", async (t) => {
  const client = await training(t);
  const page = `/admin/person/${ADMIN_LEAD.personId}/rate`;
  assert.equal(await landingPage(client, ADMIN_LEAD, page), "/admin");
});

test("without a page, with an unknown or a foreign one everybody starts as usual", async (t) => {
  const client = await training(t);
  for (const asked of [undefined, "/", "/no-such-page", "//evil.example.test", ["/admin"]]) {
    assert.equal(await landingPage(client, ADMIN, asked), "/admin");
    assert.equal(await landingPage(client, LEAD, asked), "/group");
  }
});
