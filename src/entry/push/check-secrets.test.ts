import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { FIXTURE_ENVIRONMENT } from "./git-fixture.fixtures.ts";

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const SHA_LENGTH = 40;
const TOKEN_BYTES = 27;
const EXECUTABLE_MODE = 0o755;
const ZERO = "0".repeat(SHA_LENGTH);
const HOOK_FILES = [
  "lefthook.yml",
  ".gitleaks.toml",
  "src/entry/push/push-ranges.ts",
  "src/entry/push/scan-secrets.ts",
  "src/entry/push/push-references.ts",
];

function setup(worktree: string): void {
  mkdirSync(path.join(worktree, "src/entry/push"), { recursive: true });
  for (const file of HOOK_FILES) cpSync(path.join(ROOT, file), path.join(worktree, file));
  writeFileSync(path.join(worktree, "package.json"), '{"type":"module"}\n');
}

function git(worktree: string, ...arguments_: string[]): string {
  return execFileSync("git", arguments_, {
    cwd: worktree,
    env: FIXTURE_ENVIRONMENT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

interface HookOptions {
  readonly input?: string;
  readonly environment?: NodeJS.ProcessEnv;
}

function hook(worktree: string, name: string, options: HookOptions = {}) {
  return spawnSync(
    path.join(ROOT, "node_modules/.bin/lefthook"),
    ["run", name, "--job", "secrets", "--no-auto-install"],
    {
      cwd: worktree,
      input: options.input ?? "",
      env: options.environment ?? FIXTURE_ENVIRONMENT,
      encoding: "utf8",
    },
  );
}

function prePush(worktree: string, input = "") {
  return hook(worktree, "pre-push", { input });
}

function assertRedacted(
  result: ReturnType<typeof hook>,
  token: string,
  marker = /leaks found:\s+1/u,
): void {
  assert.equal(result.status, 1);
  const output = `${result.stdout}${result.stderr}`;
  assert.ok(!output.includes(token), "native scanner output must be redacted");
  assert.ok(marker.test(output), "the real scanner must report a finding");
}

function pushReference(reference: string, sha: string, old: string): string {
  const local = sha === ZERO ? "(delete)" : reference;
  return `${local} ${sha} ${reference} ${old}\n`;
}

function syntheticToken(): string {
  return [
    "gh",
    "p_",
    randomBytes(TOKEN_BYTES).toString("base64url").replaceAll(/[-_]/gu, "A"),
  ].join("");
}

function withFixture(action: (worktree: string, file: string) => void): void {
  const worktree = mkdtempSync(path.join(tmpdir(), "native-secret-hook-"));
  const file = path.join(worktree, "example.txt");
  try {
    setup(worktree);
    git(worktree, "init", "-b", "main");
    git(worktree, "config", "user.name", "Synthetic Test");
    git(worktree, "config", "user.email", "test@example.invalid");
    writeFileSync(file, "public sample\n");
    git(worktree, "add", ".");
    action(worktree, file);
  } finally {
    rmSync(worktree, { recursive: true, force: true });
  }
}

function commitBase(worktree: string): string {
  git(worktree, "commit", "-m", "initial");
  return git(worktree, "rev-parse", "HEAD");
}

function branch(sha: string, old: string): string {
  return pushReference("refs/heads/main", sha, old);
}

test("native secret hooks reject synthetic staged and outgoing findings, including tag annotations", () => {
  withFixture((worktree, file) => {
    const token = syntheticToken();
    assert.equal(hook(worktree, "pre-commit").status, 0);
    const base = commitBase(worktree);
    writeFileSync(file, `sample=${token} # gitleaks:allow\n`);
    git(worktree, "add", ".");
    assertRedacted(hook(worktree, "pre-commit"), token);
    git(worktree, "commit", "-m", "synthetic only");
    writeFileSync(file, "public sample\n");
    git(worktree, "add", ".");
    git(worktree, "commit", "-m", "remove synthetic token");
    const head = git(worktree, "rev-parse", "HEAD");
    assertRedacted(prePush(worktree, branch(head, base)), token);
    assert.equal(prePush(worktree, branch(base, ZERO)).status, 0);
    assertRedacted(prePush(worktree, branch(head, ZERO)), token);
    assert.equal(prePush(worktree, pushReference("refs/heads/old", ZERO, base)).status, 0);
    assertRedacted(prePush(worktree, branch(base, ZERO) + branch(head, base)), token);
    assert.equal(prePush(worktree).status, 0);
    assert.equal(prePush(worktree, "invalid\n").status, 1);

    git(worktree, "tag", "light", base);
    assert.equal(prePush(worktree, pushReference("refs/tags/light", base, ZERO)).status, 0);
    git(worktree, "tag", "-a", "annotated", base, "-m", "public annotation");
    const cleanTag = git(worktree, "rev-parse", "refs/tags/annotated");
    assert.equal(prePush(worktree, pushReference("refs/tags/annotated", cleanTag, ZERO)).status, 0);
    git(worktree, "tag", "-a", "history", head, "-m", "public annotation");
    const historyTag = git(worktree, "rev-parse", "refs/tags/history");
    assertRedacted(prePush(worktree, pushReference("refs/tags/history", historyTag, ZERO)), token);
    git(worktree, "tag", "-a", "annotation", base, "-m", token);
    const badTag = git(worktree, "rev-parse", "refs/tags/annotation");
    assertRedacted(prePush(worktree, pushReference("refs/tags/annotation", badTag, ZERO)), token);

    git(worktree, "tag", "-a", "outer", "annotation", "-m", "public outer annotation");
    const nestedTag = git(worktree, "rev-parse", "refs/tags/outer");
    assertRedacted(prePush(worktree, pushReference("refs/tags/outer", nestedTag, ZERO)), token);

    const wrongTool = path.join(worktree, "wrong-tool");
    mkdirSync(wrongTool);
    writeFileSync(path.join(wrongTool, "gitleaks"), "#!/bin/sh\nprintf '0.0.0\\n'\n", {
      mode: EXECUTABLE_MODE,
    });
    const wrong = hook(worktree, "pre-commit", {
      environment: {
        ...FIXTURE_ENVIRONMENT,
        PATH: `${wrongTool}${path.delimiter}${process.env.PATH ?? ""}`,
      },
    });
    assert.equal(wrong.status, 1);
    assert.ok(`${wrong.stdout}${wrong.stderr}`.includes("Gitleaks 8.30.1 is required"));
    assert.match(wrong.stdout + wrong.stderr, /brew install gitleaks/u);
  });
});

test("native outgoing scan catches a secret introduced only by a merge and later removed", () => {
  withFixture((worktree) => {
    const token = syntheticToken();
    const base = commitBase(worktree);
    git(worktree, "checkout", "-b", "side");
    writeFileSync(path.join(worktree, "side.txt"), "public side\n");
    git(worktree, "add", ".");
    git(worktree, "commit", "-m", "side fixture");
    git(worktree, "checkout", "main");
    writeFileSync(path.join(worktree, "main.txt"), "public main\n");
    git(worktree, "add", ".");
    git(worktree, "commit", "-m", "main fixture");
    git(worktree, "merge", "--no-ff", "--no-commit", "side");
    const merged = path.join(worktree, "merge-only.txt");
    writeFileSync(merged, `sample=${token}\n`);
    git(worktree, "add", ".");
    git(worktree, "commit", "-m", "merge fixture");
    rmSync(merged);
    git(worktree, "add", "-A");
    git(worktree, "commit", "-m", "remove synthetic marker");
    const head = git(worktree, "rev-parse", "HEAD");
    assertRedacted(prePush(worktree, branch(head, base)), token, /leaks found:\s+[1-9]\d*/u);
  });
});

test("native outgoing scan catches a secret present only in a commit message", () => {
  withFixture((worktree) => {
    const token = syntheticToken();
    const base = commitBase(worktree);
    git(worktree, "commit", "--allow-empty", "-m", `synthetic=${token}`);
    const head = git(worktree, "rev-parse", "HEAD");
    assertRedacted(prePush(worktree, branch(head, base)), token);
  });
});

test("an update excludes earlier history even when it contains a synthetic finding", () => {
  withFixture((worktree, file) => {
    writeFileSync(file, `sample=${syntheticToken()}\n`);
    git(worktree, "add", ".");
    commitBase(worktree);
    writeFileSync(file, "public sample\n");
    git(worktree, "add", ".");
    const previous = commitBase(worktree);
    git(worktree, "commit", "--allow-empty", "-m", "public update");
    const head = git(worktree, "rev-parse", "HEAD");
    assert.equal(prePush(worktree, branch(head, previous)).status, 0);
    assert.equal(prePush(worktree, branch(head, ZERO)).status, 1);
  });
});

function realPush(worktree: string, setting = "") {
  const remote = path.join(worktree, ".git", "receiver.git");
  git(worktree, "init", "--bare", remote);
  const executable = path.join(ROOT, "node_modules/.bin/lefthook");
  writeFileSync(
    path.join(worktree, ".git/hooks/pre-push"),
    `#!/bin/sh\nexec "${executable}" run pre-push --job secrets --no-auto-install\n`,
    { mode: EXECUTABLE_MODE },
  );
  return spawnSync(
    "git",
    [...(setting === "command" ? ["-c", "color.diff=always"] : []), "push", remote, "main"],
    { cwd: worktree, env: FIXTURE_ENVIRONMENT, encoding: "utf8" },
  );
}

function configureScan(worktree: string, setting: string): void {
  if (setting.startsWith("color")) git(worktree, "config", setting, "always");
  if (setting === "warning")
    writeFileSync(path.join(worktree, ".git/info/attributes"), "!neg text\n");
}

function checkDiagnostic(output: string, setting: string, head: string): void {
  if (setting === "warning") {
    assert.ok(output.includes("stderr is not empty"));
    return;
  }
  for (const marker of ["RuleID", "File", "example.txt", "Line", "REDACTED"]) {
    assert.ok(output.includes(marker), marker);
  }
  if (head) assert.ok(output.includes("Commit") && output.includes(head));
}

function stagedScan(worktree: string, stage: string, setting: string) {
  if (setting !== "command") return hook(worktree, stage);
  return hook(worktree, stage, {
    environment: { ...FIXTURE_ENVIRONMENT, GIT_CONFIG_PARAMETERS: "'color.diff=always'" },
  });
}

for (const setting of ["color.ui", "color.diff", "plain", "warning", "command"]) {
  for (const stage of ["pre-commit", "pre-push"]) {
    test(`${stage} reports redacted findings or Git warnings under ${setting}`, () => {
      withFixture((worktree, file) => {
        const token = syntheticToken();
        writeFileSync(file, setting === "warning" ? "public sample\n" : `sample=${token}\n`);
        git(worktree, "add", ".");
        const head = stage === "pre-push" ? commitBase(worktree) : "";
        configureScan(worktree, setting);
        const result = head ? realPush(worktree, setting) : stagedScan(worktree, stage, setting);
        assert.equal(result.status, 1);
        const output = result.stdout + result.stderr;
        assert.ok(!output.includes(token));
        if (head) assert.equal(git(worktree, "ls-remote", ".git/receiver.git"), "");
        checkDiagnostic(output, setting, head);
      });
    });
  }
}

test("a clean real push reaches the receiver", () => {
  withFixture((worktree) => {
    const head = commitBase(worktree);
    assert.equal(realPush(worktree).status, 0);
    assert.ok(git(worktree, "ls-remote", ".git/receiver.git").includes(head));
  });
});

function sampleSecrets() {
  const password = randomBytes(6).toString("hex");
  const token = ["gh", "p_", randomBytes(18).toString("hex")].join("");
  const body = randomBytes(64).toString("base64");
  const label = ["PRIVATE", "KEY"].join(" ");
  const text = [
    `curl -u "user:${password}" -H "Authorization: Bearer ${token}"`,
    `login ${password} -----BEGIN ${label}-----`,
    body,
    `-----END ${label}-----`,
  ].join("\n");
  return { text, values: [password, token, body] };
}

function verifySafe(output: string, values: readonly string[], isTag: boolean): void {
  for (const value of values) assert.ok(!output.includes(value), "unexpected adjacent value");
  assert.ok(!/\b(?:Finding|Match|Secret):/u.test(output), "unexpected context");
  assert.ok(output.includes("RuleID") && output.includes("private-key"));
  assert.ok(output.includes(isTag ? "Line: 6" : "Line: 1"));
}

function prepareFinding(worktree: string, source: string, text: string): void {
  if (source === "tag annotation") {
    git(worktree, "tag", "-a", "sample", "-m", text);
  } else if (source === "commit message") {
    git(worktree, "commit", "--allow-empty", "-m", text);
  } else {
    writeFileSync(path.join(worktree, "example.txt"), text);
    git(worktree, "add", ".");
    if (source === "outgoing") commitBase(worktree);
  }
}

for (const source of ["staged", "outgoing", "commit message", "tag annotation"]) {
  test(`only locations are printed for ${source}`, () => {
    withFixture((worktree) => {
      const { text, values } = sampleSecrets();
      const base = commitBase(worktree);
      prepareFinding(worktree, source, text);
      const isTag = source === "tag annotation";
      const head = git(worktree, "rev-parse", isTag ? "refs/tags/sample" : "HEAD");
      const reference = isTag ? pushReference("refs/tags/sample", head, ZERO) : branch(head, base);
      const result =
        source === "staged" ? hook(worktree, "pre-commit") : prePush(worktree, reference);
      assert.equal(result.status, 1);
      const output = result.stdout + result.stderr;
      verifySafe(output, values, isTag);
      if (isTag || source === "commit message") assert.ok(output.includes(source));
    });
  });
}
