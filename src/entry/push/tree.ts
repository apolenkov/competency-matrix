// Git supplies one proposed update per line to the pre-push hook.
import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";

const OBJECT = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
const ZERO = /^0+$/u;
const BATCH = 100;
const EXECUTABLE = 0o100;
const FIELD_LIMIT = 5;

interface Update {
  next: string;
  commit: string;
  previous: string;
}

export function git(...arguments_: string[]): string {
  return execFileSync("git", arguments_, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trimEnd();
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
