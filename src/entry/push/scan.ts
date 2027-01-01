import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

import { git, updates } from "./tree.ts";

const MAX_BYTES = 33_554_432;

function scan(arguments_: string[], input?: Buffer): void {
  const check = spawnSync(
    "gitleaks",
    [...arguments_, "--redact=100", "--ignore-gitleaks-allow", "--no-banner"],
    {
      input,
      stdio: ["pipe", "ignore", "inherit"],
      env: {
        ...process.env,
        GIT_NO_REPLACE_OBJECTS: "1",
        GIT_CONFIG_PARAMETERS: [process.env.GIT_CONFIG_PARAMETERS, "'color.diff=false'"]
          .filter(Boolean)
          .join(" "),
      },
    },
  );
  if (check.status !== 0) throw new Error("Gitleaks did not pass");
}

// Keep commit and tag text out of error messages, including when Git itself fails.
function scanText(arguments_: string[]): Buffer {
  const output = spawnSync("git", arguments_, {
    maxBuffer: MAX_BYTES,
    stdio: ["ignore", "pipe", "ignore"],
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
  });
  if (output.status !== 0) throw new Error("Could not read outgoing metadata");
  scan(["stdin"], output.stdout);
  return output.stdout;
}

function rangeFor(commit: string, previous: string): string {
  // For a new ref or a missing remote object, scan the entire reachable history.
  const old = spawnSync("git", ["rev-parse", "--verify", previous + "^{commit}"], {
    stdio: "ignore",
  });
  return old.status === 0 ? previous + ".." + commit : commit;
}

function scanTags(object: string): void {
  let current = object;
  while (git("cat-file", "-t", current) === "tag") {
    const tag = scanText(["cat-file", "tag", current]);
    const objectLine = tag.subarray(0, tag.indexOf("\n")).toString("ascii");
    if (!/^object (?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(objectLine)) throw new Error("Invalid tag");
    current = objectLine.slice("object ".length);
  }
}

export function scanUpdates(input: string): void {
  const version = spawnSync("gitleaks", ["version"], { encoding: "utf8" });
  if (version.status !== 0 || version.stdout.trim() !== "8.30.1") {
    throw new Error("Use Gitleaks 8.30.1");
  }
  if (existsSync(".gitleaksignore")) {
    throw new Error("Gitleaks did not pass: .gitleaksignore is not allowed");
  }
  const ranges = new Set<string>();
  for (const { next, commit, previous } of updates(input)) {
    scanTags(next);
    ranges.add(rangeFor(commit, previous));
  }
  for (const range of ranges) {
    scan(["git", "--log-opts=-m --full-history " + range]);
    scanText(["log", "--format=%B", range]);
  }
}
