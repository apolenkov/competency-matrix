"use client";

import type { JSX } from "react";

import type { PersonalSkill } from "../../contract/personal.ts";
import {
  PersonalSkills,
  type PersonalSkillsProperties,
  useOwnBlock,
} from "../personal/personal-skills.tsx";
import { useFreshAction } from "./use-settled-action.ts";

/**
What the person is doing with their own skills. They have their own requests, so nothing here waits for the
sheet, and nothing of the sheet touches them: whoever shows the sheet holds this above its screens.
*/
export function useOwnSkills(viewerId: string): PersonalSkillsProperties["own"] {
  const act = useFreshAction(viewerId);
  return useOwnBlock({
    add: (draft) => act((api) => api.addOwnSkill.mutate(draft)),
    edit: (id, draft) => act((api) => api.editOwnSkill.mutate({ id, ...draft })),
    remove: (id) => act((api) => api.removeOwnSkill.mutate({ id })),
    restore: (id) => act((api) => api.restoreOwnSkill.mutate({ id })),
  });
}

/**
The person's own skills under the sheet.
*/
export function OwnSkillsBlock(properties: PersonalSkillsProperties): JSX.Element {
  return (
    <div className="own-skills">
      <PersonalSkills {...properties} />
    </div>
  );
}

export interface OwnSkillsProperties {
  readonly skills: readonly PersonalSkill[];
  readonly viewerId: string;
}

/**
The own skills alone, while nobody asks for the sheet.
*/
export function OwnSkills({ skills, viewerId }: OwnSkillsProperties): JSX.Element {
  return <OwnSkillsBlock skills={skills} own={useOwnSkills(viewerId)} />;
}
