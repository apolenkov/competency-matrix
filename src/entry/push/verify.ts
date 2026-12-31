import { readFileSync } from "node:fs";

import { scanUpdates } from "./scan.ts";
import { verifyTree } from "./tree.ts";

const stage = process.argv[2];
if (stage !== "before" && stage !== "after") throw new Error("Expected before or after");
const input = readFileSync(0, "utf8");
verifyTree(input);
if (stage === "before") scanUpdates(input);
