/**
One line of the table of scores by role. Only the administrator gets it.
*/
export interface RoleScore {
  readonly roleName: string;
  /**
  Out of 1000.
  */
  readonly points: number;
  /**
  Null while the calculation gives no grade.
  */
  readonly level: string | null;
  /**
  Why the level is absent, in the words of the calculation itself; null where the level stands.
  */
  readonly levelReason: string | null;
}
