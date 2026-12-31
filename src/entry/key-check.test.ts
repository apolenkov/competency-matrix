import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const ROOT = path.join(import.meta.dirname, "../..");
const LEFTHOOK = path.join(ROOT, "node_modules/lefthook/bin/index.js");
const PASSED = { status: 0, printed: false };
const STOPPED = { status: 1, printed: false };

test("the key check before commit stops a key, hides it and lets a clean edit pass", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "key-check-"));
  try {
    // Nothing is inherited but PATH: a hook that runs this test points GIT_DIR at the real repository.
    const environment = { PATH: process.env.PATH, HOME: folder, GIT_CONFIG_SYSTEM: "/dev/null" };
    const git = (...arguments_: readonly string[]) =>
      execFileSync("git", arguments_, { cwd: folder, env: environment });
    // A made-up key, put together here so that the repository holds none.
    const key = ["ghp", randomBytes(18).toString("hex")].join("_");
    const check = (text: string, settings: Readonly<Record<string, string>> = {}) => {
      writeFileSync(path.join(folder, "note.txt"), text);
      git("add", "note.txt");
      const result = spawnSync(
        process.execPath,
        [LEFTHOOK, "run", "pre-commit", "--command", "secrets", "--no-auto-install"],
        { cwd: folder, encoding: "utf8", env: { ...environment, ...settings } },
      );
      const output = result.stdout + result.stderr;
      assert.match(output, /secrets/u, "the job did not run");
      return { status: result.status, printed: output.includes(key) };
    };
    git("init", "--quiet");
    copyFileSync(path.join(ROOT, "lefthook.yml"), path.join(folder, "lefthook.yml"));

    assert.deepEqual(check("clean\n"), PASSED);
    assert.deepEqual(check(`token = "${key}"\n`), STOPPED);
    assert.deepEqual(check(`token = "${key}" # gitleaks:allow\n`), STOPPED);
    writeFileSync(path.join(folder, ".gitleaksignore"), "note.txt:github-pat:1\n");
    git("add", ".gitleaksignore");
    assert.deepEqual(check(`token = "${key}"\n`), STOPPED);
    git("rm", "--quiet", "-f", ".gitleaksignore");
    // What `git -c color.ui=always commit` hands to its hooks, then the same through GIT_CONFIG_COUNT.
    const option = { GIT_CONFIG_PARAMETERS: "'color.ui=always'" };
    const counted = {
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "color.diff",
      GIT_CONFIG_VALUE_0: "always",
    };
    assert.deepEqual(check(`token = "${key}"\n`, option), STOPPED);
    assert.deepEqual(check(`token = "${key}"\n`, counted), STOPPED);
    // Git refuses this repository unless the trust given by `git -c safe.directory` reaches the scanner.
    const trusted = {
      GIT_TEST_ASSUME_DIFFERENT_OWNER: "1",
      GIT_CONFIG_PARAMETERS: "'safe.directory'='*'",
    };
    assert.deepEqual(check("clean\n", trusted), PASSED);
    assert.deepEqual(check(`token = "${key}"\n`, trusted), STOPPED);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
