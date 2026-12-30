// Verify the actual Git push refs, index and disk bytes; Git's cached file stats are not enough.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readlinkSync, realpathSync } from "node:fs";
import path from "node:path";

import { isZeroSha, parsePushReferences, type PushReference } from "./push-references.ts";

const OWNER_EXECUTE = 0o100;
const SHA1_HEX_LENGTH = 40;
const HASH_PATTERN = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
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

function git(arguments_: readonly string[], environment: NodeJS.ProcessEnv = ENVIRONMENT): string {
  return execFileSync("git", arguments_, {
    encoding: "utf8",
    env: environment,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function contextPaths(environment: NodeJS.ProcessEnv): readonly string[] {
  return git(CONTEXT_PATHS, environment)
    .trim()
    .split("\n")
    .map((entry) => realpathSync(entry));
}

function checkContext(): string {
  // Git discovers the correct index for a linked worktree without these overrides.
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
    throw new Error(
      "Git context points outside the checked worktree or its default index; clear the override before pushing",
    );
  }
  return root;
}

function splitNulls(output: string): string[] {
  return output.split("\0").filter((item) => item.length > 0);
}

function commitOf(reference: string): string {
  return git([
    "rev-parse",
    "--verify",
    "--end-of-options",
    [reference, "^{commit}"].join(""),
  ]).trim();
}

function checkReferences(references: readonly PushReference[], head: string): void {
  for (const { local, sha } of references) {
    if (commitOf(local) !== head || commitOf(sha) !== head) {
      throw new Error(
        "Outgoing commit is not checked-out HEAD; check out the branch before pushing",
      );
    }
  }
}

interface TreeEntry {
  readonly mode: string;
  readonly hash: string;
  readonly filePath: string;
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

function checkIndex(entries: readonly TreeEntry[]): void {
  if (splitNulls(git(["ls-files", "-v", "-z"])).some((line) => /^[a-zS]/u.test(line))) {
    throw new Error(
      "Hidden index flags (assume-unchanged or skip-worktree); clear them before pushing",
    );
  }
  const actual = splitNulls(git(["ls-files", "--stage", "-z"])).toSorted(compareStrings);
  const expected = entries
    .map(({ mode, hash, filePath }) => `${mode} ${hash} 0\t${filePath}`)
    .toSorted(compareStrings);
  if (actual.join("\0") !== expected.join("\0")) {
    throw new Error("Staged files differ from outgoing commit; commit or stash them first");
  }
  if (git(["ls-files", "--others", "--exclude-standard", "-z"]) !== "") {
    throw new Error("Untracked files may affect checks; commit or remove them before pushing");
  }
}

const ENTRY_FIELDS = 3;

function parseEntry(row: string): TreeEntry {
  const tab = row.indexOf("\t");
  const [mode, type, hash] = row.slice(0, Math.max(0, tab)).split(" ", ENTRY_FIELDS);
  if (!mode || !hash || tab === -1 || type !== "blob" || !HASH_PATTERN.test(hash)) {
    throw new Error(
      "Unsupported or malformed tracked tree entry; verify Git metadata before pushing",
    );
  }
  return { mode, hash, filePath: row.slice(tab + 1) };
}

function readTrackedBytes(root: string, entry: TreeEntry): Buffer {
  const target = path.join(root, entry.filePath);
  if (realpathSync(path.dirname(target)) !== path.resolve(path.dirname(target))) {
    throw new Error(`Tracked path moved: ${entry.filePath}`);
  }
  const stats = lstatSync(target);
  if (entry.mode === "120000" && stats.isSymbolicLink()) {
    return readlinkSync(target, { encoding: "buffer" });
  }
  const expectedMode = stats.mode & OWNER_EXECUTE ? "100755" : "100644";
  if (!stats.isFile() || entry.mode !== expectedMode) {
    throw new Error(`Tracked file mode differs: ${entry.filePath}`);
  }
  return readFileSync(target);
}

function checkFile(root: string, entry: TreeEntry): void {
  const content = readTrackedBytes(root, entry);
  const algorithm = entry.hash.length === SHA1_HEX_LENGTH ? "sha1" : "sha256";
  const hash = createHash(algorithm)
    .update(`blob ${content.length}\0`)
    .update(content)
    .digest("hex");
  if (hash !== entry.hash) {
    throw new Error(
      `Tracked bytes differ: ${entry.filePath}; commit or restore them before pushing`,
    );
  }
}

function checkTree(input: string): void {
  const references = parsePushReferences(input).filter(({ sha }) => !isZeroSha(sha));
  if (references.length === 0) return;
  if (
    process.env.GIT_REPLACE_REF_BASE ||
    git(["for-each-ref", "--format=%(refname)", "refs/replace"]).trim()
  ) {
    throw new Error(
      "Git replacement objects can affect checks; remove the replacement refs before pushing",
    );
  }
  const root = checkContext();
  const head = commitOf("HEAD");
  checkReferences(references, head);
  const entries = splitNulls(git(["ls-tree", "-r", "-z", "--full-tree", head])).map((row) =>
    parseEntry(row),
  );
  checkIndex(entries);
  for (const entry of entries) checkFile(root, entry);
  console.log(`Checked outgoing HEAD ${head}`);
}

try {
  checkTree(readFileSync(0, "utf8"));
} catch (error) {
  // Do not print errors returned by child commands; they may contain paths from the environment.
  const message =
    error instanceof Error && error.name === "Error" && !("status" in error)
      ? `Pre-push: ${error.message}`
      : "Cannot verify outgoing tree; resolve Git or filesystem errors before pushing";
  console.error(message);
  process.exitCode = 1;
}
