import { useRouter } from "next/navigation";
import { type JSX, useState } from "react";

import type { AdminRights, PersonView } from "../../contract/person.ts";
import { Problem } from "../admin/problem.tsx";
import type { ActionRefusal } from "../admin/use-screen-actions.ts";
import { ConfirmLine } from "../shell/confirm-line.tsx";
import { PersonChoice } from "./person-choice.tsx";
import {
  isRightsAsked,
  isShownAdmin,
  pickRights,
  rightsAsk,
  rightsNote,
  type RightsPick,
  takenRights,
} from "./rights-pick.ts";

const YES = "yes";
const NO = "no";
const ANSWERS = [
  { id: NO, name: "нет" },
  { id: YES, name: "да" },
];
const OWN_RIGHTS = "Свои права администратора меняет другой администратор";

/**
Sends the choice alone, past the save of the card; null when the server has accepted it.
*/
export type SetRights = (isAdmin: boolean, changesSeen: number) => Promise<ActionRefusal | null>;

export interface RightsControl {
  readonly pick: RightsPick | null;
  readonly isAsking: boolean;
  /**
  Why the server has refused the choice, shown in the question itself.
  */
  readonly problem: string;
  readonly choose: (isAdmin: boolean) => void;
  readonly cancel: () => void;
  readonly confirm: () => Promise<void>;
}

export function useRights({ rights }: PersonView, onRights: SetRights): RightsControl {
  const router = useRouter();
  const [pick, setPick] = useState<RightsPick | null>(null);
  const [problem, setProblem] = useState("");
  const isAsking = rights !== null && isRightsAsked(rights, pick);
  const change = (next: RightsPick | null): void => {
    setProblem("");
    setPick(next);
  };
  return {
    pick,
    isAsking,
    problem,
    choose: (isAdmin) => {
      if (rights !== null) change(pickRights(rights, isAdmin));
    },
    cancel: () => {
      if (isAsking) change(null);
      // After a refusal or a lost reply the card may show rights that are no longer so.
      if (isAsking && problem !== "") router.refresh();
    },
    confirm: async () => {
      if (rights === null || !isRightsAsked(rights, pick)) return;
      setProblem("");
      const refusal = await onRights(pick.isAdmin, pick.over);
      if (refusal === null) change(takenRights(rights, pick.isAdmin));
      else setProblem(refusal.words);
    },
  };
}

interface FieldProperties {
  readonly rights: AdminRights | null;
  readonly control: RightsControl;
  readonly isBusy: boolean;
}

/**
Whether the person is an administrator. The own card has no such choice and says who makes it.
*/
export function RightsField({ rights, control, isBusy }: FieldProperties): JSX.Element {
  if (rights === null) return <small>{OWN_RIGHTS}</small>;
  return (
    <PersonChoice
      title="Администратор"
      hint="Администратор"
      items={ANSWERS}
      empty={null}
      note={rightsNote(rights)}
      isBusy={isBusy}
      value={isShownAdmin(rights, control.pick) ? YES : NO}
      onChange={(next) => {
        control.choose(next === YES);
      }}
    />
  );
}

interface AskProperties extends FieldProperties {
  readonly name: string;
}

/**
The question before the rights are given or taken; a refusal stands in it, beside the answers.
*/
export function RightsAsk({ name, rights, control, isBusy }: AskProperties): JSX.Element | null {
  const { pick, problem, cancel, confirm } = control;
  if (rights === null || !isRightsAsked(rights, pick)) return null;
  return (
    <ConfirmLine
      {...rightsAsk(name, pick.isAdmin, rights.signInNeed)}
      confirmLabel={pick.isAdmin ? "Дать права" : "Снять права"}
      isBusy={isBusy}
      onConfirm={() => {
        void confirm();
      }}
      onCancel={cancel}
    >
      <Problem text={problem} />
    </ConfirmLine>
  );
}
