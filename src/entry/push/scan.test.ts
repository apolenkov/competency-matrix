import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";

import { repository, update } from "./repository.fixtures.ts";

// Only artificial values in a disposable local Git repository.
function marker(): string {
  return ["ghp", randomBytes(18).toString("hex")].join("_");
}

function stopped(result: { status: number | null; output: string }, value: string): void {
  assert.equal(result.output.includes(value), false);
  assert.notEqual(result.status, 0);
  assert.match(result.output, /Gitleaks did not pass/u);
}

test("a clean update following the remote commit passes", (context) => {
  const { base, write, commit, check } = repository(context);
  write("two");
  const input = update(commit(), base);
  assert.equal(check(input).status, 0);
});

test("a finding in an earlier outgoing commit is still redacted after removal", (context) => {
  const { base, write, commit, check } = repository(context);
  const value = marker();
  write(value);
  commit();
  write("three");
  const input = update(commit(), base);
  stopped(check(input), value);
});

test("a finding in the message alone stops the push", (context) => {
  const { write, commit, check } = repository(context);
  const value = marker();
  write("clean");
  const input = update(commit(value));
  stopped(check(input), value);
});

test("an annotated tag is checked independently of its commit", (context) => {
  const { git, check } = repository(context);
  const value = marker();
  git("tag", "-a", "release", "-m", value);
  const input = update(git("rev-parse", "release"));
  stopped(check(input), value);
});

test("a merge resolution is scanned even when both parents are clean", (context) => {
  const { git, write, commit, check } = repository(context);
  git("switch", "-qc", "topic");
  write("topic", "additional.txt");
  commit();
  git("switch", "-q", "main");
  write("work");
  const previous = commit();
  git("merge", "--quiet", "--no-commit", "topic");
  const value = marker();
  write(value);
  const input = update(commit(), previous);
  stopped(check(input), value);
});

test("a missing remote object still checks the local history", (context) => {
  const { write, commit, check } = repository(context);
  const value = marker();
  write(value);
  const input = update(commit(), "a".repeat(40));
  stopped(check(input), value);
});

test("an inline allow comment does not suppress a finding", (context) => {
  const { base, write, commit, check } = repository(context);
  const value = marker();
  write(`token = "${value}" # gitleaks:allow\n`);
  const input = update(commit(), base);
  stopped(check(input), value);
});

test("a committed ignore file does not suppress a finding", (context) => {
  const { base, write, commit, check } = repository(context);
  const value = marker();
  write("note.txt:github-pat:1\n", ".gitleaksignore");
  write(`token = "${value}"\n`);
  const input = update(commit(), base);
  stopped(check(input), value);
});
