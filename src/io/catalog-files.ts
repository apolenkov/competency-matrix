import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

function catalogDirectory(environment: NodeJS.ProcessEnv): string {
  return environment.CATALOG_DATA_DIR ?? (existsSync("data/catalog.json") ? "data" : "../data");
}

export function readData(file: string): unknown {
  const directory = path.resolve(catalogDirectory(process.env));
  const target = path.resolve(directory, file);
  if (!target.startsWith(directory + path.sep)) throw new Error("Invalid catalog path");
  return JSON.parse(readFileSync(target, "utf8"));
}

export const catalogIndex = z
  .object({
    roles: z.array(z.string().min(1)).min(1),
    firstTopic: z.record(z.string(), z.string()),
    supplement: z.array(z.string()),
    skills: z.array(z.string().regex(/^skills\/[^/]+\.json$/u)).min(1),
    thresholds: z.array(z.number()),
  })
  .parse(readData("catalog.json"));
export const ROLES = catalogIndex.roles;
export const FIRST_TOPIC = catalogIndex.firstTopic;
