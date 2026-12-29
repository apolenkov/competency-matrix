import { type RefObject, useEffect, useRef, useState } from "react";

import type { TeamView } from "../../contract/teams.ts";
import type { TeamsOverview } from "../../contract/teams.ts";
import { type ScreenActions, useScreenActions } from "./use-screen-actions.ts";

/**
The forms of the screen. One stands open at a time; the ones of a team name it.
*/
type Form = "person" | "team" | "add" | "rename" | "delete";

interface Opened {
  readonly form: Form;
  readonly teamId: string | null;
}

export interface TeamsBoard extends TeamsOverview {
  readonly control: ScreenActions;
  /**
  Whether the server would refuse the viewer this move: they lead the team and would check the person.
  */
  readonly isClosed: (team: TeamView, personId: string) => boolean;
  /**
  The place the cursor goes to after the last action: a key of placeOf, or the name of a new team.
  */
  readonly landing: string;
  readonly isOpen: (form: Form, teamId?: string | null) => boolean;
  readonly open: (form: Form, teamId?: string | null) => void;
  /**
  Folds the open form and returns the cursor to the button that had opened it.
  */
  readonly close: () => void;
  /**
  Folds the form that has done its work and sends the cursor to what has appeared.
  */
  readonly finish: (landing: string) => void;
  readonly land: (landing: string) => void;
}

export function placeOf(form: Form, teamId: string | null = null): string {
  return `${form} ${teamId ?? ""}`;
}

export function useTeamsBoard(overview: TeamsOverview, viewerId: string): TeamsBoard {
  const control = useScreenActions(viewerId);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [landing, setLanding] = useState("");
  return {
    ...overview,
    control,
    isClosed: ({ leadId }, personId) =>
      leadId === viewerId && overview.closedToOwnTeam.includes(personId),
    landing,
    land: setLanding,
    isOpen: (form, teamId = null) => opened?.form === form && opened.teamId === teamId,
    open: (form, teamId = null) => {
      setLanding("");
      setOpened({ form, teamId });
    },
    close: () => {
      setLanding(opened === null ? "" : placeOf(opened.form, opened.teamId));
      setOpened(null);
    },
    finish: (place) => {
      setLanding(place);
      setOpened(null);
    },
  };
}

/**
Calls the cursor to a control that has just appeared. Without the scroll the window stays where it is:
whoever moves several people out of one team keeps their place in it.
*/
export function useLanding<T extends HTMLElement>(
  isLanded: boolean,
  shouldScroll = true,
): RefObject<T | null> {
  const place = useRef<T>(null);
  useEffect(() => {
    if (isLanded) place.current?.focus({ preventScroll: !shouldScroll });
  }, [isLanded, shouldScroll]);
  return place;
}
