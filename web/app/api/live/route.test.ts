import assert from "node:assert/strict";
import test from "node:test";

import { GET } from "./route.ts";

test("liveness is available without a configured database", () => {
  const response = GET();
  assert.equal(response.status, 204);
  assert.equal(response.body, null);
});
