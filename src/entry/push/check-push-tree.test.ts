import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { gitFixtureEnvironment } from "./git-fixture.fixtures.ts";

const CHECK = path.join(import.meta.dirname, "check-push-tree.ts");

function runCheck(directory: string, environment: NodeJS.ProcessEnv, input: string) {
  return spawnSync(process.execPath, [CHECK], {
    cwd: directory,
    input,
    encoding: "utf8",
    env: environment,
  });
}

function runGit(
  directory: string,
  environment: NodeJS.ProcessEnv,
  arguments_: readonly string[],
): string {
  return execFileSync("git", arguments_, {
    cwd: directory,
    env: environment,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

test("outgoing gate distinguishes checked bytes from stale Git state and wrong refs", () => {
  const worktree = mkdtempSync(path.join(tmpdir(), "outgoing-tree-"));
  const alternate = mkdtempSync(path.join(tmpdir(), "alternate-tree-"));
  // Simulate a parent hook pointing to another repository, even in standalone runs.
  const environment = gitFixtureEnvironment({
    ...process.env,
    GIT_DIR: path.join(alternate, "foreign"),
  });
  assert.equal(environment.GIT_DIR, undefined);
  const git = (...arguments_: string[]): string => runGit(worktree, environment, arguments_);
  const run = (input: string, overrides: NodeJS.ProcessEnv = {}, directory = worktree) =>
    runCheck(directory, { ...environment, ...overrides }, input);
  const file = path.join(worktree, "example.txt");
  try {
    git("init", "-b", "main");
    git("config", "user.name", "Synthetic Test");
    git("config", "user.email", "test@example.invalid");
    writeFileSync(file, "first\n");
    git("add", ".");
    git("commit", "-m", "initial");
    const first = git("rev-parse", "HEAD");
    writeFileSync(file, "clean\n");
    git("add", ".");
    git("commit", "-m", "second");
    const head = git("rev-parse", "HEAD");
    const references = (sha: string): string => `${sha} ${sha} refs/heads/main ${first}\n`;
    const push = (sha: string) => run(references(sha));
    assert.equal(push(head).status, 0);
    assert.equal(push(first).status, 1);
    assert.equal(run("").status, 0);
    assert.equal(run("  ").status, 1);
    assert.equal(run("bad refs\n").status, 1);
    const timing = statSync(file);
    writeFileSync(file, "dirty\n");
    utimesSync(file, timing.atime, timing.mtime);
    assert.equal(push(head).status, 1);
    assert.match(push(head).stderr, /Tracked bytes differ/u);
    git("add", ".");
    assert.match(push(head).stderr, /Staged files differ/u);
    git("reset", "--hard", head);
    for (const [enable, disable] of [
      ["--assume-unchanged", "--no-assume-unchanged"],
      ["--skip-worktree", "--no-skip-worktree"],
    ] as const) {
      git("update-index", enable, "example.txt");
      assert.match(push(head).stderr, /Hidden index flags/u);
      git("update-index", disable, "example.txt");
    }
    writeFileSync(path.join(worktree, "extra.txt"), "untracked");
    const deletion = `(delete) ${"0".repeat(head.length)} refs/heads/old ${first}\n`;
    assert.equal(run(deletion).status, 0);
    assert.equal(run(deletion + deletion.replace("old", "older")).status, 0);
    assert.equal(run(`${deletion}invalid\n`).status, 1);
    assert.match(run(deletion + references(head)).stderr, /Untracked files/u);
    assert.match(run(references(first) + deletion).stderr, /not checked-out HEAD/u);
    assert.match(push(head).stderr, /Untracked files/u);
    git("add", "-N", "extra.txt");
    assert.equal(git("diff", "--cached", "--name-only", "HEAD"), "");
    assert.equal(git("ls-files", "--others", "--exclude-standard"), "");
    assert.match(push(head).stderr, /Staged files differ/u);
    git("reset", "--hard", head);
    assert.equal(push(head).status, 0);
    const index = path.join(alternate, "index");
    execFileSync("git", ["read-tree", "HEAD"], {
      cwd: worktree,
      env: { ...environment, GIT_INDEX_FILE: index },
    });
    writeFileSync(file, "dirty\n");
    git("add", ".");
    writeFileSync(file, "clean\n");
    assert.match(
      run(references(head), { GIT_INDEX_FILE: index }).stderr,
      /Git context points outside/u,
    );
    git("reset", "--hard", head);
    const other = path.join(alternate, "other");
    mkdirSync(other);
    writeFileSync(path.join(other, "example.txt"), "clean\n");
    writeFileSync(file, "dirty\n");
    assert.match(
      run(references(head), { GIT_WORK_TREE: other }).stderr,
      /Git context points outside/u,
    );
    git("reset", "--hard", head);
    const linked = path.join(alternate, "linked");
    git("worktree", "add", "--detach", linked, head);
    assert.equal(run(references(head), {}, linked).status, 0);
    assert.equal(
      run(
        references(head),
        {
          GIT_WORK_TREE: linked,
          GIT_DIR: git("-C", linked, "rev-parse", "--absolute-git-dir"),
          GIT_INDEX_FILE: git(
            "-C",
            linked,
            "rev-parse",
            "--path-format=absolute",
            "--git-path",
            "index",
          ),
        },
        linked,
      ).status,
      0,
    );
    git("worktree", "remove", linked);
    assert.equal(push(head).status, 0);
    git("replace", head, first);
    assert.match(push(head).stderr, /replacement objects/u);
    git("replace", "-d", head);
    assert.equal(push(head).status, 0);
  } finally {
    rmSync(worktree, { recursive: true, force: true });
    rmSync(alternate, { recursive: true, force: true });
  }
});
