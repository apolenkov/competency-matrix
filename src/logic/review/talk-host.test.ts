import assert from "node:assert/strict";
import test from "node:test";

import { relationTo, type Viewer } from "./access.ts";
import { canHostTalk } from "./talk-host.ts";

const PARTIES = { personId: "employee", reviewerId: "lead" };
const canHost = (personId: string, isAdmin: boolean): boolean => {
  const viewer: Viewer = { personId, isAdmin };
  return canHostTalk(viewer, relationTo(viewer, PARTIES));
};

test("the administrator leads the talk and issues the result, never their own", () => {
  assert.equal(canHost("head", true), true);
  assert.equal(canHost("lead", true), true);
  assert.equal(canHost("lead", false), false);
  assert.equal(canHost("employee", true), false);
  assert.equal(canHost("colleague", false), false);
});
