/**
A question on the spot: one short sentence, and under it what will happen after the answer.
*/
export interface Ask {
  readonly question: string;
  readonly note?: string;
}

/**
The end of every question about a delete.
*/
export const RESTORE_NOTE = "Вернуть можно в течение 30 дней.";
