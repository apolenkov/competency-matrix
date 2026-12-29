/**
A person's own skills, and the decisions of an administrator about them.
*/
import { z } from "zod";

import { RATINGS } from "../../contract/sheet.ts";
import { keepSkillPersonal, promoteSkill } from "../admin/suggestions.ts";
import {
  addOwnSkill,
  editOwnSkill,
  removeOwnSkill,
  restoreOwnSkill,
} from "../person/own-skills.ts";
import { id, signedIn, text } from "./procedure.ts";

const MOST_ROLES = 100;

const value = z.literal(RATINGS);
const draft = z.object({ name: text, about: text, value: value.nullable() });
const one = z.object({ id });
const shown = one.extend({ name: text, about: text });

export const personalProcedures = {
  addOwnSkill: signedIn
    .input(draft)
    .mutation(({ ctx: { client, viewer }, input }) => addOwnSkill(client, viewer, input)),
  editOwnSkill: signedIn
    .input(draft.extend({ id }))
    .mutation(({ ctx: { client, viewer }, input }) => editOwnSkill(client, viewer, input)),
  removeOwnSkill: signedIn
    .input(one)
    .mutation(({ ctx: { client, viewer }, input }) => removeOwnSkill(client, viewer, input.id)),
  restoreOwnSkill: signedIn
    .input(one)
    .mutation(({ ctx: { client, viewer }, input }) => restoreOwnSkill(client, viewer, input.id)),
  promoteSkill: signedIn
    .input(shown.extend({ topicId: id, roleIds: z.array(id).max(MOST_ROLES), need: value }))
    .mutation(({ ctx: { client, viewer }, input }) => promoteSkill(client, viewer, input)),
  keepSkillPersonal: signedIn
    .input(shown)
    .mutation(({ ctx: { client, viewer }, input }) => keepSkillPersonal(client, viewer, input)),
};
