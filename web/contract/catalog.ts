/**
Roles and skills as the administrator changes them. A change reaches the next period only.
*/
export interface RoleRow {
  readonly id: string;
  readonly name: string;
  /**
  Skills with a required mark above zero.
  */
  readonly needed: number;
  /**
  Skills with a weight in the role: the points, the course of the period and the analysis count only them.
  */
  readonly scored: number;
}

/**
A skill of the catalogue under its topic, outside any role.
*/
export interface CatalogSkill {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly stageId: string;
}

interface RoleViewSkill {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  /**
  The mark the role asks for, 0 to 3.
  */
  readonly need: number;
  /**
  Whether the skill has a weight in the role. A skill may be asked for and still give no points.
  */
  readonly isScored: boolean;
  /**
  The points of the skill as the next period takes them: all the skills of a role hold 1000 together.
  */
  readonly points: number;
}

export interface RoleViewTopic {
  /**
  The id of the stage.
  */
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly skills: readonly RoleViewSkill[];
}

export interface RoleView {
  readonly minimum: number;
  readonly id: string;
  readonly name: string;
  /**
  Without the viewer: nobody learns their own role.
  */
  readonly people: number;
  readonly topics: readonly RoleViewTopic[];
}
