"use client";

import type { JSX } from "react";

import type { SuggestionQueue } from "../../contract/personal.ts";
import { Suggestions } from "../personal/suggestions.tsx";
import { useFreshAction } from "./use-settled-action.ts";

export interface SkillSuggestionsProperties {
  readonly queue: SuggestionQueue;
  readonly viewerId: string;
}

/**
The skills people have added for themselves, waiting for the decision of an administrator.
*/
export function SkillSuggestions({ queue, viewerId }: SkillSuggestionsProperties): JSX.Element {
  const decide = useFreshAction(viewerId);
  return (
    <div className="own-skills">
      <Suggestions
        {...queue}
        promote={({ id, name, about }, { roleIds, ...choice }) =>
          decide((api) =>
            api.promoteSkill.mutate({ id, name, about, ...choice, roleIds: [...roleIds] }),
          )
        }
        keepPersonal={({ id, name, about }) =>
          decide((api) => api.keepSkillPersonal.mutate({ id, name, about }))
        }
      />
    </div>
  );
}
