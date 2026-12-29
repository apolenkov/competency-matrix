/**
A complete version has one entry per skill, including unanswered skills.
*/
export interface SheetEntry {
  readonly skillId: string;
  readonly name: string;
  readonly value: number | null;
  readonly note: string;
}

export interface EntryDelta {
  readonly skillId: string;
  readonly name: string;
  readonly before: SheetEntry;
  readonly after: SheetEntry;
}

export interface SheetRevision {
  readonly id: string;
  readonly at: string;
  readonly author: string;
  readonly problem?: string;
  readonly kind: "start" | "edit" | "restore";
  readonly changes: readonly EntryDelta[];
}

export interface RestorePreview {
  readonly revisionId: string;
  readonly expected: string;
  readonly changes: readonly EntryDelta[];
  readonly problem: string | null;
}
