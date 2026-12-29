import { z } from "zod";

import { readData } from "./catalog-files.ts";

export const inlineTopics = z
  .record(z.string(), z.string())
  .parse(readData("skill-hints/topics.json"));
