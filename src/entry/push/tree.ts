// Git supplies one proposed update per line to the pre-push hook.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";

const OBJECT = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
const ZERO = /^0+$/u;
const BATCH = 100;
const EXECUTABLE = 0o100;
const FIELD_LIMIT = 5;
const ENVIRONMENT: NodeJS.ProcessEnv = { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" };
const CONTEXT_OVERRIDES = new Set([
  "GIT_DIR",
  "GIT_COMMON_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_OBJECT_DIRECTORY",
]);
const CONTEXT_PATHS = [
  "rev-parse",
  "--path-format=absolute",
  "--show-toplevel",
  "--git-dir",
  "--git-common-dir",
  "--git-path",
  "index",
  "--git-path",
  "objects",
];

interface Update {
  next: string;
  commit: string;
  previous: string;
}

export function git(...arguments_: string[]): string {
  return execFileSync("git", arguments_, {
    encoding: "utf8",
    env: ENVIRONMENT,
    stdio: ["ignore", "pipe", "pipe"],
  }).trimEnd();
}

function resolvePath(entry: string): string {
  return existsSync(entry)
    ? realpathSync(entry)
    : path.join(realpathSync(path.dirname(entry)), path.basename(entry));
}

function contextPaths(environment: NodeJS.ProcessEnv): readonly string[] {
  return execFileSync("git", CONTEXT_PATHS, {
    encoding: "utf8",
    env: environment,
    stdio: ["ignore", "pipe", "pipe"],
  })
    .trim()
    .split("\n")
    .map((entry) => resolvePath(entry));
}

function checkContext(): void {
  const normal = Object.fromEntries(
    Object.entries(ENVIRONMENT).filter(([name]) => !CONTEXT_OVERRIDES.has(name)),
  );
  const effective = contextPaths(ENVIRONMENT);
  const expected = contextPaths(normal);
  const [root] = effective;
  if (
    !root ||
    root !== realpathSync(process.cwd()) ||
    effective.join("\0") !== expected.join("\0")
  ) {
    throw new Error("Git context points outside the checked worktree");
  }
}

function checkReplaceReferences(): void {
  if (
    process.env.GIT_REPLACE_REF_BASE ||
    git("for-each-ref", "--format=%(refname)", "refs/replace")
  ) {
    throw new Error("Git replacement objects are not allowed");
  }
}

function update(line: string): Update | undefined {
  const [source, next, target, previous, extra] = line.split(" ", FIELD_LIMIT);
  if (!source || !next || !previous || extra !== undefined || !target?.startsWith("refs/")) {
    throw new Error("Expected a Git pre-push update");
  }
  if (!OBJECT.test(next) || !OBJECT.test(previous) || next.length !== previous.length) {
    throw new Error("Invalid Git object name");
  }
  if (ZERO.test(next)) {
    if (source !== "(delete)" || ZERO.test(previous)) throw new Error("Invalid deletion");
    return;
  }
  const commit = git("rev-parse", "--verify", next + "^{commit}");
  return { next, commit, previous };
}

export function updates(input: string): Update[] {
  return input.trim()
    ? input
        .trimEnd()
        .split("\n")
        .map((line) => update(line))
        .filter((reference) => reference !== undefined)
    : [];
}

function regularFile(entry: string) {
  const tab = entry.indexOf("\t");
  const [mode, id] = entry.slice(0, tab).split(" ", 2);
  const file = entry.slice(tab + 1);
  const stat = lstatSync(file);
  if (!stat.isFile() || mode !== (stat.mode & EXECUTABLE ? "100755" : "100644")) {
    throw new Error("Tracked file type or mode changed");
  }
  return { file, id };
}

// Do not rely on the index stat cache, assume-unchanged or skip-worktree flags.
function checkBytes(): void {
  const rows = git("ls-files", "--stage", "-z").split("\0").filter(Boolean);
  for (let index = 0; index < rows.length; index += BATCH) {
    const files = rows.slice(index, index + BATCH).map((entry) => regularFile(entry));
    const hashes = git("hash-object", "--no-filters", "--", ...files.map(({ file }) => file));
    if (hashes !== files.map(({ id }) => id).join("\n")) throw new Error("Tracked bytes changed");
  }
}

export function verifyTree(input: string): void {
  checkReplaceReferences();
  checkContext();
  const tree = git("rev-parse", "HEAD^{tree}");
  for (const { commit } of updates(input)) {
    if (git("rev-parse", commit + "^{tree}") !== tree) {
      throw new Error("Run the checks from the tree being pushed");
    }
  }
  if (git("write-tree") !== tree || git("status", "--porcelain", "--untracked-files=all")) {
    throw new Error("Commit or put aside local changes before pushing");
  }
  checkBytes();
}
