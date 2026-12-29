interface TopicRow {
  readonly topic: string;
  /**
  In the order of the people; null when the person has no such skills.
  */
  readonly means: readonly (number | null)[];
  readonly mean: number;
}

/**
The weakest topic first.
*/
export interface WeakTopics {
  readonly people: readonly string[];
  readonly rows: readonly TopicRow[];
}

/**
The group of a tech lead: their own marks only.
*/
export interface GroupSheet {
  readonly periodTitle: string;
  readonly people: readonly {
    readonly reviewId: string;
    readonly name: string;
    /**
    Skills the tech lead has sent an answer for.
    */
    readonly answered: { readonly done: number; readonly total: number };
  }[];
  readonly topics: WeakTopics;
}
