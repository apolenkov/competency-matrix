import type { Viewer } from "../../../src/logic/review/access.ts";
import type { CatalogSkill, RoleRow, RoleView, RoleViewTopic } from "../../contract/catalog.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { refuseIf } from "../refusal.ts";
import { BOOKS } from "../store/books.ts";
import type { Store } from "../store/database.ts";
import {
  findRole,
  liveRoles,
  needCounts,
  needsOf,
  roleHolders,
  type StoredRole,
} from "../store/roles.ts";
import { liveSkillRows } from "../store/skills.ts";
import { storedCatalog } from "../store/stored-catalog.ts";
import { onCatalog } from "./catalog-work.ts";

/**
The skills that give points in the role, by its name, with the points a new period would take.
*/
async function pointsIn(store: Store): Promise<(roleName: string) => ReadonlyMap<string, number>> {
  const { roles, skills } = await storedCatalog(store);
  return (roleName) => {
    const place = roles.indexOf(roleName);
    return new Map(
      skills.flatMap(({ id, weights }) => {
        const points = weights[place] ?? 0;
        return points > 0 ? [[id, points] as const] : [];
      }),
    );
  };
}

export function roleList(client: PrismaClient, viewer: Viewer): Promise<RoleRow[]> {
  return onCatalog(client, viewer, async (store) => {
    const needed = await needCounts(store);
    const scoredIn = await pointsIn(store);
    const roles = await liveRoles(store);
    return roles.map(({ id, name }) => ({
      id,
      name,
      needed: needed.get(id) ?? 0,
      scored: scoredIn(name).size,
    }));
  });
}

/**
Every living skill with its topic: the skills are edited right in the list of the topics.
*/
export function skillList(client: PrismaClient, viewer: Viewer): Promise<CatalogSkill[]> {
  return onCatalog(client, viewer, (store) => liveSkillRows(store));
}

async function topicsOf(
  store: Store,
  { id: roleId, name: roleName }: StoredRole,
): Promise<RoleViewTopic[]> {
  const needs = await needsOf(store, roleId);
  const pointsOf = await pointsIn(store);
  const points = pointsOf(roleName);
  const skills = await liveSkillRows(store);
  const stages = await BOOKS.stage.rows(store);
  return stages.map(({ id, name, about = "" }) => ({
    id,
    name,
    about,
    skills: skills
      .filter((skill) => skill.stageId === id)
      .map((skill) => ({
        id: skill.id,
        name: skill.name,
        about: skill.about,
        need: needs.get(skill.id) ?? 0,
        isScored: points.has(skill.id),
        points: points.get(skill.id) ?? 0,
      })),
  }));
}

export function roleView(client: PrismaClient, viewer: Viewer, roleId: string): Promise<RoleView> {
  return onCatalog(client, viewer, async (store) => {
    const role = await findRole(store, roleId);
    refuseIf(role === null, "Такой роли нет");
    const name = role?.name ?? "";
    const holders = await roleHolders(store, viewer.personId);
    const people = holders.filter((held) => held === name).length;
    return {
      id: roleId,
      name,
      minimum: role?.minimum ?? 0,
      people,
      topics: await topicsOf(store, { id: roleId, name }),
    };
  });
}
