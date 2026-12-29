/**
Whose marks count for a person. The one place of the values and of their words: the database, the
rights, the card and the journal all read them from here.
*/
export const RATING_MODE = {
  /**
  The person and the tech lead.
  */
  withLead: "LEAD",
  /**
  The person alone.
  */
  selfOnly: "SELF",
  /**
  The person and the administrator in place of the tech lead.
  */
  withAdmin: "ADMIN",
  /**
  Nobody rates: the person stands out of the assessment.
  */
  none: "NONE",
} as const;

export type RatingMode = (typeof RATING_MODE)[keyof typeof RATING_MODE];

export const RATING_MODES = Object.values(RATING_MODE);

export const RATING_MODE_NAMES: Readonly<Record<RatingMode, string>> = {
  [RATING_MODE.withLead]: "Самооценка и оценка лида",
  [RATING_MODE.selfOnly]: "Только самооценка, лид не нужен",
  [RATING_MODE.withAdmin]: "Самооценка и оценка администратора",
  [RATING_MODE.none]: "Не оценивать",
};
