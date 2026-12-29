import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("PostgreSQL suite includes the team move and snapshot checks", () => {
  const manifest = readFileSync(new URL("../../package.json", import.meta.url), "utf8");
  assert.ok(manifest.includes("web/server/**/*.check.ts"));
  for (const file of ["admin/team-move", "store/snapshot"]) {
    assert.ok(readFileSync(new URL(`../server/${file}.check.ts`, import.meta.url), "utf8").length);
  }
});
