import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";

const WIDTH = 40;
export const ZERO = "0".repeat(WIDTH);
const SCRIPT = path.join(import.meta.dirname, "verify.ts");

export function update(next: string, previous = ZERO): string {
  return `refs/heads/main ${next} refs/heads/main ${previous}\n`;
}

interface CheckResult {
  status: number | null;
  output: string;
}

interface Repository {
  base: string;
  cwd: string;
  check: (input?: string, stage?: string) => CheckResult;
  checkEnvironment: (extra: Readonly<Record<string, string>>) => CheckResult;
  git: (...arguments_: string[]) => string;
  write: (content: string, file?: string) => void;
  commit: (message?: string) => string;
}

function makeFolder(context: TestContext): string {
  const folder = mkdtempDisposableSync(path.join(tmpdir(), "outgoing-"));
  context.after(() => {
    folder.remove();
  });
  return folder.path;
}

interface RunOptions {
  cwd: string;
  environment: Readonly<Record<string, string | undefined>>;
  input: string;
  stage: string;
}

function runScript({ cwd, environment, input, stage }: RunOptions): CheckResult {
  const result = spawnSync(process.execPath, [SCRIPT, stage], {
    cwd,
    env: environment,
    input,
    encoding: "utf8",
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

function initGit(git: (...arguments_: string[]) => string): void {
  git("init", "--quiet", "--initial-branch=main");
  git("config", "user.name", "Example");
  git("config", "user.email", "test@example.invalid");
}

export function repository(context: TestContext): Repository {
  const cwd = makeFolder(context);
  const environment = { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_SYSTEM: "/dev/null" };
  const git = (...arguments_: string[]) =>
    execFileSync("git", arguments_, { cwd, env: environment, encoding: "utf8" }).trimEnd();
  const write = (content: string, file = "note.txt") => {
    writeFileSync(path.join(cwd, file), content);
  };
  const commit = (message = "update") => {
    git("add", ".");
    git("commit", "--quiet", "-m", message);
    return git("rev-parse", "HEAD");
  };
  initGit(git);
  write("one\n");
  const base = commit();
  const check = (input = update(base), stage = "before") =>
    runScript({ cwd, environment, input, stage });
  const checkEnvironment = (extra: Readonly<Record<string, string>>) =>
    runScript({
      cwd,
      environment: { ...environment, ...extra },
      input: update(base),
      stage: "before",
    });
  return { base, check, checkEnvironment, git, write, commit, cwd };
}
