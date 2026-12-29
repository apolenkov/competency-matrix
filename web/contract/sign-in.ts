/**
What the sign-in pages and the server agree on.
*/

/**
One refusal for an unknown address and for a wrong password: the two must not be told apart.
*/
export type SignInRefusal = "wrong" | "locked";

/**
An invented person of the training mode. In the work mode none of them leaves the server.
*/
export interface TrainingPerson {
  /**
  The name with the mark of the role.
  */
  readonly caption: string;
  readonly email: string;
  /**
  Empty once the person has named a password of their own.
  */
  readonly password: string;
}

export const SHORTEST_PASSWORD = 12;
export const LONGEST_PASSWORD = 128;

/**
Counted in signs and not in code units: a rare letter is one sign for the person who types it.
*/
export function lengthOf(password: string): number {
  return password.replaceAll(/./gsu, ".").length;
}

/**
The length is the only rule.
*/
export function isPasswordLength(password: string): boolean {
  const length = lengthOf(password);
  return length >= SHORTEST_PASSWORD && length <= LONGEST_PASSWORD;
}

const MAIL = /^[^\s@]+@[^\s@]+$/u;
const LONGEST_MAIL = 254;

/**
The address on its way from the page of a new password to the sign-in: after the #, where no server meets it.
*/
export function mailFragment(mail: string): string {
  return mail === "" ? "" : `#${new URLSearchParams({ mail }).toString()}`;
}

/**
Empty for any other fragment: only an address of the mail belongs in the field.
*/
export function mailIn(fragment: string): string {
  const mail = new URLSearchParams(fragment.replace(/^#/u, "")).get("mail") ?? "";
  return mail.length <= LONGEST_MAIL && MAIL.test(mail) ? mail : "";
}

/**
The page that takes a one-time link. The token stands after the #, which a browser never sends.
*/
export const NEW_PASSWORD_PAGE = "/sign-in/password";
