/**
What the journal says of a saved team: who has come and who has left, and what has become of the team itself.
*/
import { changeLine } from "../review/wording.ts";
import type { Store } from "../store/database.ts";
import { changedPart, writeDecision } from "../store/journal.ts";
import { namesOf } from "../store/people.ts";
import { type StoredTeam, type TeamData, type TeamPlaces, teamPlaces } from "../store/teams.ts";

/**
The same line as after a move on the card of the person, and none for whoever stays where they were.
*/
export async function noteMoves(store: Store, actorId: string, before: TeamPlaces): Promise<void> {
  const after = await teamPlaces(store, before.keys().toArray());
  const moved = Array.from(before, ([targetId, from]) => ({
    targetId,
    from,
    to: after.get(targetId) ?? null,
  })).filter(({ from, to }) => from?.id !== to?.id);
  for (const { targetId, from, to } of moved) {
    const subject = changedPart("команда", from?.name ?? null, to?.name ?? null) ?? "";
    await writeDecision(store, { actorId, action: "CHANGE_PERSON", targetId, subject });
  }
}

/**
Empty when neither the name nor the tech lead has changed: the people have lines of their own.
*/
async function changeOf(store: Store, before: StoredTeam | null, after: TeamData): Promise<string> {
  if (before === null) return `новая команда «${after.name}»`;
  const leads = [before.leadId, after.leadId].filter((id) => id !== null);
  const names = await namesOf(store, leads);
  const change = changeLine([
    changedPart("название", before.name, after.name),
    changedPart(
      "лид",
      names.get(before.leadId ?? "") ?? null,
      names.get(after.leadId ?? "") ?? null,
    ),
  ]);
  return change === "" ? "" : `«${before.name}», ${change}`;
}

export async function noteTeam(
  store: Store,
  actorId: string,
  { before, after }: { readonly before: StoredTeam | null; readonly after: TeamData },
): Promise<void> {
  const subject = await changeOf(store, before, after);
  if (subject === "") return;
  const lead = after.leadId === null ? {} : { targetId: after.leadId };
  await writeDecision(store, { actorId, action: "CHANGE_TEAM", ...lead, subject });
}
