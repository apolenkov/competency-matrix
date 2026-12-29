/**
The calls the roles screens make: only the finished procedures of the router.
*/
import type { Rating } from "../../contract/sheet.ts";
import type { ScreenActions } from "../admin/use-screen-actions.ts";

interface RoleDraft {
  readonly name: string;
  /**
  The role to take the needed marks from; empty builds the role from zero.
  */
  readonly baseId: string;
}

interface SkillDraft {
  /**
  Absent for a new skill.
  */
  readonly skillId?: string;
  readonly name: string;
  readonly about: string;
  readonly stageId: string;
}

interface NeedTarget {
  readonly roleId: string;
  readonly skillId: string;
  readonly need: Rating;
}

function didCreateRole(control: ScreenActions, draft: RoleDraft): Promise<boolean> {
  return control.didAct((api) =>
    api.createRole.mutate({
      name: draft.name.trim(),
      ...(draft.baseId !== "" && { baseId: draft.baseId }),
    }),
  );
}

function didRenameRole(control: ScreenActions, roleId: string, name: string): Promise<boolean> {
  return control.didAct((api) => api.renameRole.mutate({ roleId, name: name.trim() }));
}

function didDropRole(control: ScreenActions, roleId: string): Promise<boolean> {
  return control.didAct((api) => api.deleteRole.mutate({ roleId }));
}

function didSetNeed(
  control: ScreenActions,
  { roleId, skillId, need }: NeedTarget,
): Promise<boolean> {
  return control.didAct((api) => api.setNeed.mutate({ roleId, skillId, need }));
}

function didSetPoints(
  control: ScreenActions,
  target: { readonly roleId: string; readonly skillId: string; readonly points: number },
): Promise<boolean> {
  return control.didAct((api) => api.setPoints.mutate(target));
}

function didSaveSkill(control: ScreenActions, draft: SkillDraft): Promise<boolean> {
  return control.didAct((api) =>
    api.saveSkill.mutate({
      ...(draft.skillId !== undefined && { skillId: draft.skillId }),
      name: draft.name.trim(),
      about: draft.about.trim(),
      stageId: draft.stageId,
    }),
  );
}

function didDropSkill(control: ScreenActions, skillId: string): Promise<boolean> {
  return control.didAct((api) => api.deleteSkill.mutate({ skillId }));
}

/**
A skill born inside one topic: only its name is asked, the rest the server fills in.
*/
function didCreateSkill(control: ScreenActions, stageId: string, name: string): Promise<boolean> {
  return didSaveSkill(control, { name, about: "", stageId });
}

export {
  didCreateRole as createRole,
  didCreateSkill as createSkill,
  didDropRole as dropRole,
  didDropSkill as dropSkill,
  didRenameRole as renameRole,
  didSaveSkill as saveSkill,
  didSetNeed as setNeed,
  didSetPoints as setPoints,
};
