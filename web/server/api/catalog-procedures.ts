/**
Roles, skills and reference books; only an administrator reads or changes them.
*/
import { z } from "zod";

import { roleList, roleView } from "../admin/catalog-views.ts";
import { deleteEntry, moveEntry, saveEntry } from "../admin/dictionary-actions.ts";
import { dictionaries } from "../admin/dictionary-views.ts";
import {
  changeRoleName,
  createRole,
  removeRole,
  setNeed,
  setPoints,
  setRoleMinimum,
} from "../admin/role-actions.ts";
import { removeSkill, saveSkill } from "../admin/skill-actions.ts";
import { id, mark, signedIn, text } from "./procedure.ts";

const MOST_POINTS = 1000;
// One skill cannot hold the whole role: the others share what is left.
const MOST_SKILL_POINTS = 999;

const kind = z.enum(["product", "job", "grade", "level", "stage", "scale"]);
const role = z.object({ roleId: id });
const direction = z.union([z.literal(-1), z.literal(1)]);
const entry = z.object({ kind, id });

const entryFields = z.object({
  kind,
  id: id.optional(),
  name: text,
  gradeId: id.nullable().optional(),
  expectedLevelId: id.nullable().optional(),
  fromPoints: z.int().min(0).max(MOST_POINTS).optional(),
  about: text.optional(),
});

export const catalogProcedures = {
  roles: signedIn.query(({ ctx: { client, viewer } }) => roleList(client, viewer)),
  role: signedIn
    .input(role)
    .query(({ ctx: { client, viewer }, input: { roleId } }) => roleView(client, viewer, roleId)),
  createRole: signedIn
    .input(z.object({ name: text, baseId: id.optional() }))
    .mutation(({ ctx: { client, viewer }, input }) => createRole(client, viewer, input)),
  setRoleMinimum: signedIn
    .input(role.extend({ minimum: text }))
    .mutation(({ ctx: { client, viewer }, input }) => setRoleMinimum(client, viewer, input)),
  renameRole: signedIn
    .input(role.extend({ name: text }))
    .mutation(({ ctx: { client, viewer }, input }) => changeRoleName(client, viewer, input)),
  deleteRole: signedIn
    .input(role)
    .mutation(({ ctx: { client, viewer }, input: { roleId } }) =>
      removeRole(client, viewer, roleId),
    ),
  setNeed: signedIn
    .input(role.extend({ skillId: id, need: mark }))
    .mutation(({ ctx: { client, viewer }, input }) => setNeed(client, viewer, input)),
  setPoints: signedIn
    .input(role.extend({ skillId: id, points: z.int().min(0).max(MOST_SKILL_POINTS) }))
    .mutation(({ ctx: { client, viewer }, input }) => setPoints(client, viewer, input)),
  saveSkill: signedIn
    .input(z.object({ skillId: id.optional(), name: text, about: text, stageId: id }))
    .mutation(({ ctx: { client, viewer }, input }) => saveSkill(client, viewer, input)),
  deleteSkill: signedIn
    .input(z.object({ skillId: id }))
    .mutation(({ ctx: { client, viewer }, input: { skillId } }) =>
      removeSkill(client, viewer, skillId),
    ),
};

export const dictionaryProcedures = {
  dictionaries: signedIn.query(({ ctx: { client, viewer } }) => dictionaries(client, viewer)),
  saveEntry: signedIn
    .input(entryFields)
    .mutation(({ ctx: { client, viewer }, input }) => saveEntry(client, viewer, input)),
  moveEntry: signedIn
    .input(entry.extend({ step: direction }))
    .mutation(({ ctx: { client, viewer }, input }) => moveEntry(client, viewer, input)),
  deleteEntry: signedIn
    .input(entry.extend({ replacementId: id.optional() }))
    .mutation(({ ctx: { client, viewer }, input }) => deleteEntry(client, viewer, input)),
};
