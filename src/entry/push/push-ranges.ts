// The native pre-push hook receives one validated outgoing object and range pair per line.
import { readFileSync } from "node:fs";

import { isZeroSha, parsePushReferences } from "./push-references.ts";

const outgoing = parsePushReferences(readFileSync(0, "utf8")).filter(({ sha }) => !isZeroSha(sha));
for (const { sha, previous } of outgoing) {
  // New refs have no old object: examine the complete reachable history.
  const range = isZeroSha(previous) ? sha : `${previous}..${sha}`;
  console.log(`${sha} ${range}`);
}
