/**
An action the rules do not allow. Its text goes to the screen, so it never names a rating.
*/
export class Refusal extends Error {
  override readonly name = "Refusal";
}

/**
One answer for a missing review and for somebody else's: the text does not tell which it is.
*/
export const FOREIGN = "Такой оценки нет или она вам не видна";

export function refuseIf(isRefused: boolean, message: string): void {
  if (isRefused) throw new Refusal(message);
}
