import type { JSX } from "react";

import type { Item } from "./model.ts";
import type { SheetState } from "./use-sheet.ts";

const NOTE_LIMIT = 2000;

export interface SkillNoteProperties {
  readonly item: Item;
  readonly state: SheetState;
}

function titleOf(item: Item, isLead: boolean): string {
  if (item.cannotRate) return "Почему не можете оценить";
  return isLead ? "Почему так" : "Пример из работы";
}

function NoteField({ item, state }: SkillNoteProperties): JSX.Element {
  const isReasonMissing = item.cannotRate && item.note.trim() === "";
  return (
    <>
      <textarea
        id={`note-${item.id}`}
        className="inp"
        rows={2}
        maxLength={NOTE_LIMIT}
        aria-required={item.cannotRate}
        aria-invalid={isReasonMissing}
        aria-describedby={isReasonMissing ? `reason-${item.id}` : undefined}
        value={item.note}
        onChange={(event) => {
          state.editor.write(item, event.target.value);
        }}
        onBlur={() => {
          state.editor.flush(item.id);
        }}
      />
      {isReasonMissing && (
        <span className="reason" id={`reason-${item.id}`}>
          Укажите причину
        </span>
      )}
    </>
  );
}

/**
The words beside the mark: an example of the employee, a remark of whoever rates, or the reason of
a refusal. A sent answer shows them and lets nobody change them.
*/
export function SkillNote({ item, state }: SkillNoteProperties): JSX.Element | null {
  const title = titleOf(item, state.isLead);
  if (item.sent) {
    return item.note === "" ? null : (
      <p className="sub small">
        {title}: {item.note}
      </p>
    );
  }
  return (
    <div className="pop-note">
      <label htmlFor={`note-${item.id}`}>{title}</label>
      <NoteField item={item} state={state} />
    </div>
  );
}
