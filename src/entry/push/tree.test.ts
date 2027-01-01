import assert from "node:assert/strict";
import { chmodSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { repository, update, ZERO } from "./repository.fixtures.ts";
import { updates } from "./tree.ts";

test("a push with no updates has no outgoing commits", () => {
  assert.deepEqual(updates(""), []);
});

test("only a deletion may have a zero source", () => {
  assert.throws(() => updates(update(ZERO, "1".repeat(40))), /deletion/u);
  assert.deepEqual(updates(`(delete) ${ZERO} refs/heads/topic ${"1".repeat(40)}\n`), []);
});

test("truncated or extra fields stop the check", () => {
  assert.throws(() => updates("refs/heads/main"), /update/u);
  assert.throws(() => updates(update("1".repeat(40)).trim() + " extra"), /update/u);
});

test("object names must be full and of the same length", () => {
  assert.throws(() => updates(update("a".repeat(10))), /object/u);
  assert.throws(() => updates(update("a".repeat(64), ZERO)), /object/u);
});

test("a clean branch can be published", (context) => {
  const { check } = repository(context);
  assert.equal(check().status, 0);
});

test("a deletion checks the local tree without trying to resolve the zero object", (context) => {
  const { check, base } = repository(context);
  assert.equal(check(`(delete) ${ZERO} refs/heads/old ${base}\n`).status, 0);
});

test("a different outgoing tree among multiple updates is refused", (context) => {
  const { write, commit, base, check } = repository(context);
  write("new work");
  const next = commit();
  assert.match(check(update(next) + update(base)).output, /tree being pushed/u);
});

test("an older commit with identical files is allowed", (context) => {
  const { git, base, check } = repository(context);
  git("commit", "--allow-empty", "-qm", "same tree");
  assert.equal(check(update(base)).status, 0);
});

test("an uncommitted index stops the checks", (context) => {
  const { write, git, check } = repository(context);
  write("added");
  git("add", "note.txt");
  assert.match(check().output, /local changes/u);
});

test("a file edited during the checks stops the final step", (context) => {
  const { write, check } = repository(context);
  assert.equal(check().status, 0);
  write("changed");
  assert.match(check(undefined, "after").output, /local changes/u);
});

test("an untracked source is not part of the tested revision", (context) => {
  const { write, check } = repository(context);
  write("extra", "new.ts");
  assert.match(check().output, /local changes/u);
});

test("a missing tracked file fails the second check", (context) => {
  const { cwd, check } = repository(context);
  unlinkSync(path.join(cwd, "note.txt"));
  assert.notEqual(check(undefined, "after").status, 0);
});

test("the check compares content even if stat changes are ignored", (context) => {
  const { git, write, check } = repository(context);
  git("update-index", "--assume-unchanged", "note.txt");
  write("two\n");
  assert.match(check().output, /Tracked bytes/u);
});

test("the checkout must contain tracked files marked skip-worktree", (context) => {
  const { git, cwd, check } = repository(context);
  git("update-index", "--skip-worktree", "note.txt");
  renameSync(path.join(cwd, "note.txt"), path.join(cwd, ".git", "saved"));
  assert.notEqual(check().status, 0);
});

test("a change to the executable bit matters even if Git ignores modes", (context) => {
  const { git, cwd, check } = repository(context);
  git("config", "core.filemode", "false");
  chmodSync(path.join(cwd, "note.txt"), 0o755);
  assert.match(check().output, /file type or mode/u);
});

test("a tracked name can contain whitespace and start with a dash", (context) => {
  const { write, commit, check } = repository(context);
  write("new", "-two parts\nend");
  const input = update(commit());
  assert.equal(check(input).status, 0);
});

test("replacement refs stop the push check", (context) => {
  const { git, write, commit, base, check } = repository(context);
  write("second\n");
  const next = commit();
  git("update-ref", `refs/replace/${base}`, next);
  assert.match(check(update(next)).output, /replacement objects/u);
});

test("an overridden Git index stops the push check", (context) => {
  const { cwd, checkEnvironment } = repository(context);
  const alternate = path.join(cwd, ".git", "alternate-index");
  assert.match(checkEnvironment({ GIT_INDEX_FILE: alternate }).output, /Git context/u);
});
