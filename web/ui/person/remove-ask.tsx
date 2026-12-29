import { type JSX, useState } from "react";

import type { ScreenActions } from "../admin/use-screen-actions.ts";
import { RESTORE_NOTE } from "../shell/ask.ts";
import { DeleteConfirm } from "../shell/confirm-line.tsx";

export interface RemoveProperties {
  readonly person: {
    readonly personId: string;
    readonly name: string;
    readonly isAdmin: boolean;
  };
  readonly control: ScreenActions;
  readonly onCancel: () => void;
  readonly onRemoved: () => void;
}

const REMOVED_NOTE = "Человек исчезнет из списков, оценки останутся в журнале.";
const RIGHTS_NOTE = "Права администратора снимутся, после возврата их нужно дать снова.";

export function RemoveAsk({ person, control, onCancel, onRemoved }: RemoveProperties): JSX.Element {
  const [failed, setFailed] = useState(false);
  const drop = async (): Promise<void> => {
    const personId = person.personId;
    const isDone = await control.didAct((api) => api.deletePerson.mutate({ personId }));
    if (isDone) onRemoved();
    else setFailed(true);
  };
  const question = `${person.name} уйдёт из матрицы?`;
  const note = [REMOVED_NOTE, RESTORE_NOTE, person.isAdmin && RIGHTS_NOTE]
    .filter(Boolean)
    .join(" ");
  return (
    <DeleteConfirm
      ask={{
        question,
        note: failed && control.problem !== "" ? `${control.problem} — ${note}` : note,
      }}
      isBusy={control.busy}
      drop={drop}
      onCancel={onCancel}
    />
  );
}
