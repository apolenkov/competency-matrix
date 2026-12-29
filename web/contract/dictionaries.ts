/**
The reference books of the administrator. Nobody else gets any of them.
*/
export type DictionaryKind = "product" | "job" | "grade" | "level" | "stage" | "scale";

export interface DictionaryRow {
  /**
  For a step of the scale: its mark, "0" to "3".
  */
  readonly id: string;
  readonly name: string;
  /**
  How many people use the value: the number the words about people count. Unlike holders it leaves
  out the job titles, grades and skills that also point to the value — they are not people.
  */
  readonly uses: number;
  /**
  Everyone who holds the value — people, grades, job titles or skills; a used one is deleted only
  with a replacement, whoever its holders are.
  */
  readonly holders: number;
  /**
  The usual grade of a job title.
  */
  readonly gradeId: string | null;
  /**
  The level expected of a grade.
  */
  readonly expectedLevelId: string | null;
  /**
  Points out of 1000 a level starts at: the same units as the score by a role (src/logic/unified-model.ts).
  */
  readonly from: number | null;
  /**
  What a stage of the work holds.
  */
  readonly about: string;
}

export type Dictionaries = Readonly<Record<DictionaryKind, readonly DictionaryRow[]>>;
