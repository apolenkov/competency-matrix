/**
The choice of the rights of an administrator on the card. It never waits for the save of the other fields: it is
asked about and sent alone. A choice belongs to the state of the rights it was made over.
*/
import type { AdminRights, SignInNeed } from "../../contract/person.ts";

export interface RightsPick {
  readonly isAdmin: boolean;
  /**
  The count of changes the card showed when the choice was made; with fresh rights the choice is over.
  */
  readonly over: number;
  /**
  The server has accepted the choice, and the card has not been drawn again yet.
  */
  readonly isTaken: boolean;
}

const GIVEN =
  "Сможет видеть и менять людей, оценки, команды и справочники, читать журнал и давать права.";
const TAKEN =
  "Закроются разделы администратора: люди, анализ, команды, справочники и журнал. " +
  "Своя самооценка и оценка своих людей останутся.";

const NEEDS: Readonly<Record<SignInNeed, string>> = {
  none: "",
  email: "Войти пока нельзя: заполните почту и сохраните карточку.",
  link: "Войти пока нельзя: нажмите «Ссылка для входа» и передайте её человеку.",
  emailAndLink:
    "Войти пока нельзя: заполните почту, сохраните карточку, затем передайте человеку ссылку для входа.",
};

function isCurrent(rights: AdminRights, pick: RightsPick | null): pick is RightsPick {
  return pick?.over === rights.changes;
}

export function isShownAdmin(rights: AdminRights, pick: RightsPick | null): boolean {
  return isCurrent(rights, pick) ? pick.isAdmin : rights.isAdmin;
}

export function isRightsAsked(rights: AdminRights, pick: RightsPick | null): pick is RightsPick {
  return isCurrent(rights, pick) && !pick.isTaken;
}

/**
Going back to what the card holds is no choice.
*/
export function pickRights(
  { isAdmin: was, changes }: AdminRights,
  isNext: boolean,
): RightsPick | null {
  return isNext === was ? null : { isAdmin: isNext, over: changes, isTaken: false };
}

export function takenRights({ changes }: AdminRights, isAdmin: boolean): RightsPick {
  return { isAdmin, over: changes, isTaken: true };
}

/**
What stands by the buttons once the server has accepted the choice. One change is the own one; a later change of
another administrator takes the words away.
*/
export function takenNote({ changes }: AdminRights, pick: RightsPick | null): string {
  if (pick?.isTaken !== true || changes - pick.over > 1) return "";
  return pick.isAdmin ? "Права администратора даны" : "Права администратора сняты";
}

export function rightsAsk(
  name: string,
  isAdmin: boolean,
  need: SignInNeed,
): { readonly question: string; readonly note: string } {
  return isAdmin
    ? { question: `${name} станет администратором?`, note: `${GIVEN} ${NEEDS[need]}`.trim() }
    : { question: `${name} перестанет быть администратором?`, note: TAKEN };
}

/**
The words under the field: an administrator who cannot sign in yet.
*/
export function rightsNote({ isAdmin, signInNeed }: AdminRights): string {
  return isAdmin ? NEEDS[signInNeed] : "";
}
