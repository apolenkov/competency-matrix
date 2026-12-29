// Loaded before the server of the browser checks. The embedded database answers within one turn of the event
// loop, so a light screen is always sent whole and never shows its skeleton. A server has PostgreSQL behind a
// network: a few milliseconds here give the checks the same order of events.
import { setTimeout as pause } from "node:timers/promises";

import { PGlite } from "@electric-sql/pglite";

const answer: unknown = Reflect.get(PGlite.prototype, "query");
if (typeof answer !== "function") throw new TypeError("Missing query of the embedded database");

const ANSWER_MS = 3;
const slowAnswer = new Proxy(answer, {
  apply: async (target, database, call): Promise<unknown> => {
    await pause(ANSWER_MS);
    const result: unknown = await Reflect.apply(target, database, call);
    return result;
  },
});
Reflect.set(PGlite.prototype, "query", slowAnswer);
