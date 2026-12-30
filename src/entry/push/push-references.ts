// The four fields supplied by Git to its pre-push hook.
export interface PushReference {
  readonly local: string;
  readonly sha: string;
  readonly remote: string;
  readonly previous: string;
}

const OBJECT_ID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;

export function isZeroSha(sha: string): boolean {
  return /^0+$/u.test(sha);
}

function hasValidIds(sha: string, previous: string): boolean {
  return sha.length === previous.length && OBJECT_ID.test(sha) && OBJECT_ID.test(previous);
}

function isValidReference(parts: readonly string[]): boolean {
  const [local, sha, remote, previous, ...extra] = parts;
  if (
    !local ||
    !sha ||
    !remote ||
    !previous ||
    extra.length > 0 ||
    !remote.startsWith("refs/") ||
    !hasValidIds(sha, previous)
  ) {
    return false;
  }
  const isDeletion = isZeroSha(sha);
  return (local === "(delete)") === isDeletion && !(isDeletion && isZeroSha(previous));
}

function parseReference(line: string): PushReference {
  const parts = line.trim().split(/\s+/u);
  if (!isValidReference(parts)) {
    throw new Error("Malformed outgoing ref information");
  }
  const [local = "", sha = "", remote = "", previous = ""] = parts;
  return { local, sha, remote, previous };
}

export function parsePushReferences(input: string): readonly PushReference[] {
  return input === ""
    ? []
    : input
        .replace(/\n$/u, "")
        .split("\n")
        .map((line) => parseReference(line));
}
