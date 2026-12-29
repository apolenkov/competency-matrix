import type { PersonView, ShownState } from "../../contract/person.ts";
import { stateWord } from "../admin/team-model.ts";

/**
From when the role named here acts, said beside the choice. The own card never tells of the own check.
*/
export function roleNote({ reviewId }: Pick<PersonView, "reviewId">, isOwn: boolean): string {
  if (isOwn) return "Свою роль назначает другой администратор";
  return reviewId === null
    ? "Человека ещё не оценивают: роль действует сразу. Если оценка не идёт или роли в ней нет — " +
        "со следующей оценки."
    : "Действует со следующей оценки: сейчас человека оценивают по прежней роли.";
}

/**
The words of the state badge. A draft is told with its count, the same one the course of the period shows:
whoever has filled forty skills has started.
*/
export function stateText({ state, draft }: ShownState, isFemale: boolean): string {
  return draft === null
    ? stateWord(state, isFemale)
    : `черновик: ${String(draft.done)} из ${String(draft.total)}`;
}
