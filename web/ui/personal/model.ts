/**
The rules of the two blocks of personal skills, apart from their screens.
*/
import type { PersonalDraft, PersonalSkill, Promotion } from "../../contract/personal.ts";
import { type Rating, RATINGS } from "../../contract/sheet.ts";

export const BLANK: PersonalDraft = { name: "", about: "", value: null };

/**
The draft as it goes to the server: only its own fields, without the spaces around the words.
*/
export function tidied({ name, about, value }: PersonalDraft): PersonalDraft {
  return { name: name.trim(), about: about.trim(), value };
}

/**
The form of a skill that does not exist yet stands under this id.
*/
export const NEW_SKILL = "";

/**
What the person is doing in the block: one form at a time, and the skills removed since the page was opened.
*/
export interface OwnBlock {
  readonly form: string | null;
  readonly removed: readonly PersonalSkill[];
}

/**
Whether the open form stands on its own above the rows. A skill removed in another window leaves no row behind,
and what has been written about it is then saved as a new one.
*/
export function isFormAlone({ form }: OwnBlock, skills: readonly PersonalSkill[]): boolean {
  return form !== null && skills.every(({ id }) => id !== form);
}

/**
Said when the form has left the place of its row and stands above all the rows.
*/
export const SAVE_ANEW = "Такого навыка уже нет. Нажмите «Сохранить» ещё раз, он запишется новым";

/**
The words under the block. When the refused change was of a skill whose row has gone, they tell the way on.
*/
export function refusalWords(
  {
    form,
    removed,
    sent,
    refusal,
  }: OwnBlock & { readonly sent: string | null; readonly refusal: string },
  skills: readonly PersonalSkill[],
): string {
  const isGone = sent !== NEW_SKILL && sent === form && isFormAlone({ form, removed }, skills);
  return refusal !== "" && isGone ? SAVE_ANEW : refusal;
}

export type OwnStep =
  | { readonly kind: "open"; readonly form: string }
  | { readonly kind: "close" }
  | { readonly kind: "removed"; readonly skill: PersonalSkill }
  | { readonly kind: "restored"; readonly id: string };

export const QUIET: OwnBlock = { form: null, removed: [] };

export function afterStep(block: OwnBlock, step: OwnStep): OwnBlock {
  switch (step.kind) {
    case "open": {
      return { ...block, form: step.form };
    }
    case "close": {
      return { ...block, form: null };
    }
    case "removed": {
      return { ...block, removed: [...block.removed, step.skill] };
    }
    case "restored": {
      return { ...block, removed: block.removed.filter(({ id }) => id !== step.id) };
    }
  }
}

/**
The administrator's choice while it is being made.
*/
export interface Plan {
  readonly topicId: string;
  readonly roleIds: ReadonlySet<string>;
  readonly need: Rating | null;
}

export const NO_PLAN: Plan = { topicId: "", roleIds: new Set(), need: null };

/**
With the needed mark 0 a skill never reaches the sheet and the server refuses it, so it is not on offer.
*/
export const NEEDED_MARKS = RATINGS.filter((mark) => mark !== 0);

export function withRole(plan: Plan, roleId: string, isChosen: boolean): Plan {
  const roleIds = new Set(plan.roleIds);
  if (isChosen) roleIds.add(roleId);
  else roleIds.delete(roleId);
  return { ...plan, roleIds };
}

/**
The finished choice, or the short word about what it still lacks.
*/
export function placeOf({ topicId, roleIds, need }: Plan): Promotion | string {
  if (topicId === "" || roleIds.size === 0) return "Выберите тему и роль";
  return need === null ? "Выберите нужную оценку" : { topicId, roleIds: [...roleIds], need };
}
