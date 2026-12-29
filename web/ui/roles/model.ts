/**
Pure helpers of the roles screen: counts, words and the checks the screen makes before asking.
*/
import type { RoleViewTopic } from "../../contract/catalog.ts";
import { personWord } from "../admin/model.ts";
import { type Ask, RESTORE_NOTE } from "../shell/ask.ts";

/**
One skill row as the role view gives it.
*/
export type SkillRow = RoleViewTopic["skills"][number];

const SCALE_TOP = 3;

/**
The scale names by the mark: the row of the book whose id is the mark digit.
*/
export function scaleNames(
  rows: readonly { readonly id: string; readonly name: string }[],
): (string | undefined)[] {
  return Array.from(
    { length: SCALE_TOP + 1 },
    (_, value) => rows.find((row) => row.id === String(value))?.name,
  );
}

/**
The button words: the mark and the name of its step, "2 · with help".
*/
export function markTitle(value: number, names: readonly (string | undefined)[]): string {
  const name = names[value];
  return name === undefined ? String(value) : `${String(value)} · ${name}`;
}

function neededOf(topic: RoleViewTopic): number {
  return topic.skills.filter((skill) => skill.need > 0).length;
}

/**
Every skill name of the role, so a new name can be checked before the server is asked.
*/
export function skillNames(view: {
  readonly topics: readonly { readonly skills: readonly { readonly name: string }[] }[];
}): string[] {
  return view.topics.flatMap((topic) => topic.skills.map(({ name }) => name));
}

/**
The count in the topic head: how many skills the role asks for and the points they hold.
*/
export function needNote(topic: RoleViewTopic): string {
  const points = topic.skills.reduce((sum, skill) => sum + skill.points, 0);
  const needed = `нужно ${String(neededOf(topic))} из ${String(topic.skills.length)}`;
  return points === 0 ? needed : `${needed} · ${String(points)} ${pointWord(points)}`;
}

const PLURAL = new Intl.PluralRules("ru");
const POINT_WORDS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "балл", few: "балла" };

export function pointWord(points: number): string {
  return POINT_WORDS[PLURAL.select(points)] ?? "баллов";
}

const MOST_SKILL_POINTS = 999;

/**
The points typed for a skill, or null when they are no whole number the server would take.
*/
export function pointsOf(typed: string): number | null {
  const text = typed.trim();
  if (!/^\d{1,3}$/u.test(text)) return null;
  const points = Number(text);
  return points <= MOST_SKILL_POINTS ? points : null;
}

/**
Why the screen of the role asks for more skills than the points, the course of the period and the analysis count.
*/
export function scoreNote({ topics }: { readonly topics: readonly RoleViewTopic[] }): string {
  const needed = topics.flatMap(({ skills }) => skills.filter(({ need }) => need > 0));
  const scored = needed.filter(({ isScored }) => isScored).length;
  const rest = needed.length - scored;
  const base = `Нужных навыков: ${String(needed.length)}`;
  return rest === 0
    ? `${base}, все входят в балл.`
    : `${base}, в балл входят ${String(scored)}. Остальные ${String(rest)} оценивают, но веса в этой роли ` +
        "у них нет, и балл они не меняют. Если сменить такому навыку нужную оценку, он получит вес " +
        "со следующей оценки.";
}

/**
The name check of the new and renamed role, the two refusal phrases of the server.
*/
export function roleProblem(name: string, taken: readonly string[]): string {
  const trimmed = name.trim();
  if (trimmed === "") return "Введите название роли";
  return taken.includes(trimmed) ? "Такая роль уже есть" : "";
}

/**
The name check of the new and renamed skill, the two refusal phrases of the server.
*/
export function skillProblem(name: string, taken: readonly string[]): string {
  const trimmed = name.trim();
  if (trimmed === "") return "Введите название навыка";
  return taken.includes(trimmed) ? "Такой навык уже есть" : "";
}

/**
The question about a delete of the role: what becomes of its people and their ratings.
People named by hand fall back to the pick by scores, those who came with the role go to another one.
*/
export function roleDeleteAsk(name: string, people: number): Ask {
  const question = `Удалить роль «${name}»?`;
  const kept = `Оценки сохранятся. ${RESTORE_NOTE}`;
  if (people === 0) return { question, note: kept };
  const verb = people === 1 ? "перейдёт" : "перейдут";
  const who = `${String(people)} ${personWord(people)} с этой ролью ${verb} на подбор по баллам или в другую роль`;
  return { question, note: `${who}. ${kept}` };
}

/**
The question about a delete of the skill.
*/
export function skillDeleteAsk(name: string): Ask {
  const kept = "Он уйдёт со всех листов и счётчиков, оценки по нему сохранятся в истории.";
  return { question: `Удалить навык «${name}»?`, note: `${kept} ${RESTORE_NOTE}` };
}

/**
What a topic holds open at its rows: at most one row edits, at most one row answers the delete
ask. NO_ROW is also the cancel: it closes what stands open, so the cancel button ends the question
instead of opening the same one again.
*/
export interface RowChoice {
  readonly editing: string;
  readonly confirming: string;
}

export const NO_ROW: RowChoice = { editing: "", confirming: "" };

export const editChoice = (skillId: string): RowChoice => ({ editing: skillId, confirming: "" });

export const askChoice = (skillId: string): RowChoice => ({ editing: "", confirming: skillId });
