import type { RequestState, SkillRequest } from "../../contract/result.ts";
import type { StoredRequest } from "../store/requests.ts";

function stateOf({ isAccepted, closedAt }: StoredRequest): RequestState {
  if (isAccepted === null) return "asked";
  if (!isAccepted) return "declined";
  return closedAt === null ? "accepted" : "settled";
}

export function requestList(
  requests: readonly StoredRequest[],
  skills: readonly { readonly id: string; readonly name: string }[],
): SkillRequest[] {
  const names = new Map(skills.map(({ id, name }) => [id, name]));
  return requests.map((request) => {
    const { id, skillId, example, reply, byAdmin } = request;
    return {
      id,
      skillId,
      name: names.get(skillId) ?? "",
      example,
      state: stateOf(request),
      reply,
      byAdmin,
    };
  });
}
