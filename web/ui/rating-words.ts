import type { Rating } from "../contract/sheet.ts";

/**
The words of the marks, as they stand inside a line of text.
*/
export const RATING_WORDS: Readonly<Record<Rating, string>> = {
  0: "не знаю",
  1: "с помощью",
  2: "без помощи",
  3: "сложные задачи",
};
