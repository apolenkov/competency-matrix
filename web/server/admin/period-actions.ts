import type { Viewer } from "../../../src/logic/review/access.ts";
import { MOMENT_ZONE } from "../../contract/moment.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import type { PeriodCatalog } from "../store/catalog.ts";
import type { Store } from "../store/database.ts";
import { writeDecision } from "../store/journal.ts";
import { addPeriod, closeRow, latestPeriod, lockPeriods, openPeriodRow } from "../store/periods.ts";
import { roleHolders } from "../store/roles.ts";
import { storedCatalog } from "../store/stored-catalog.ts";
import { asAdmin } from "./work.ts";

const MONTH_BASE = 100;
const LAST_MONTH = 12;
const EMPTY_ROLE = "Есть люди с ролью без отмеченных навыков. Отметьте навыки в разделе «Навыки»";

/**
A role in which no skill is marked gives no score at all. The refusal names no role: it may be the one
the administrator themselves holds.
*/
async function readyCatalog(store: Store): Promise<PeriodCatalog> {
  const catalog = await storedCatalog(store);
  const holders = await roleHolders(store);
  const roles = new Set(holders.filter((name) => name !== ""));
  for (const role of roles) {
    const index = catalog.roles.indexOf(role);
    const isEmpty = catalog.skills.every(({ weights }) => (weights[index] ?? 0) <= 0);
    refuseIf(isEmpty, EMPTY_ROLE);
  }
  return catalog;
}

/**
The month of a new assessment, 202612: the current one by the clock of the company, or, when that is taken,
the month after the latest assessment.
*/
export function nextPeriodCode(latest: number | undefined, now: Date): number {
  const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: MOMENT_ZONE }).format(now);
  const [year = 0, month = 1] = stamp.split("-").map(Number);
  const current = year * MONTH_BASE + month;
  if (latest === undefined || current > latest) return current;
  const isDecember = latest % MONTH_BASE === LAST_MONTH;
  return (isDecember ? (Math.floor(latest / MONTH_BASE) + 1) * MONTH_BASE : latest) + 1;
}

/**
Opens a period with today's catalogue. The tech lead of the team checks its people; where there
is no tech lead the reviewer of the previous period stays.
*/
export function openPeriod(client: PrismaClient, viewer: Viewer): Promise<void> {
  return asAdmin(client, viewer, async (store) => {
    await lockPeriods(store);
    refuseIf((await openPeriodRow(store)) !== null, "Сначала подведите итоги текущей оценки");
    const latest = await latestPeriod(store);
    const code = nextPeriodCode(latest?.code, new Date());
    await addPeriod(store, { code, catalog: await readyCatalog(store) }, latest?.id);
    await writeDecision(store, { actorId: viewer.personId, action: "OPEN_PERIOD" });
  });
}

/**
After it nothing in the period changes: every action checks the period under its lock.
*/
export function closePeriod(client: PrismaClient, viewer: Viewer, periodId: string): Promise<void> {
  return asAdmin(client, viewer, async (store) => {
    refuseIf((await closeRow(store, periodId)) === 0, "Итоги уже подведены");
    await writeDecision(store, { actorId: viewer.personId, action: "CLOSE_PERIOD" });
  });
}
