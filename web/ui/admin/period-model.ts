import type { AdminRow, AdminSheet, PersonStage as Stage } from "../../contract/admin.ts";

const STAGE_TITLES: Readonly<Record<Stage, string>> = {
  filling: "Заполняют самооценку",
  waiting: "Ждут оценки лида",
  talking: "Пора поговорить и выдать итог",
  issued: "Итог выдан",
  reconsidering: "Идёт пересмотр",
};

/**
What a screen says of an issued result where it shows no points; null before the issue and while it is hidden.
*/
export function issuedWord(stage: AdminRow["stage"]): string | null {
  return stage === "issued" || stage === "reconsidering" ? STAGE_TITLES[stage] : null;
}

/**
Keep the same wording as the role in the people list.
*/
export function missingPointsNote({
  stage,
  pendingReason,
}: Pick<AdminRow, "stage" | "pendingReason">): string {
  if (stage === null) return "оценка скрыта";
  if (pendingReason !== undefined) return pendingReason;
  return stage === "talking" ? "ждёт разговора" : STAGE_TITLES[stage].toLowerCase();
}

/**
What follows the reason: the points may still come only while the assessment is open.
*/
export function pointsPromise(isClosed: boolean): string {
  return isClosed ? "" : " Балл появится, когда готовы обе оценки.";
}

/**
The words under the points; zero points carry no level name, so no dot stands before the note.
*/
export function levelLine(level: string, isPreliminary: boolean): string {
  return [level, isPreliminary ? "предварительно" : ""].filter((part) => part !== "").join(" · ");
}

/**
The page the address asks for: a whole number above zero, the first of many values,
and the first page for anything else.
*/
export function readPageParameter(value: string | string[] | undefined): number {
  const first = Array.isArray(value) ? value[0] : value;
  const page = Number(first ?? "");
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

/**
The one line over the analysis of a closed assessment; nothing is said while it is open.
*/
export function summedUpLine(closedOn: AdminSheet["closedOn"]): string | undefined {
  return closedOn === null ? undefined : `Итоги подведены ${closedOn}`;
}

export interface NextStep {
  readonly label: string;
  readonly href: string;
}

/**
The one next step of an empty place where people should stand: while no period is open
the screen asks to open it, and with the period open it asks to fill the teams.
*/
export function peopleStep(period: AdminSheet["period"]): NextStep {
  return period === null
    ? { label: "Начать новую оценку", href: "/admin" }
    : { label: "Добавить людей в команды", href: "/admin/teams" };
}
