/**
Who leads the talk and issues the result of a review. This is the only place that decides it: the actions, the
sheet of the talk, the rights to read and the tests ask here.
*/
import type { Relation, Viewer } from "./access.ts";

/**
An administrator, but never about themselves. To hand it to the tech lead, return relation === "reviewer".
*/
export function canHostTalk(viewer: Viewer, relation: Relation): boolean {
  return viewer.isAdmin && relation !== "self";
}
