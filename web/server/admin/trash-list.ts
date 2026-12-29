import type { Viewer } from "../../../src/logic/review/access.ts";
import type { TrashEntry, TrashKind } from "../../contract/people.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { dayAndMonth } from "../review/wording.ts";
import { keptTrash } from "../store/trash.ts";
import { asAdmin } from "./work.ts";

const KINDS: readonly TrashKind[] = ["team", "role", "skill", "person", "dictionary"];

export function trashList(client: PrismaClient, viewer: Viewer): Promise<TrashEntry[]> {
  return asAdmin(client, viewer, async (store) => {
    const rows = await keptTrash(store);
    return rows.map(({ id, kind, name, deletedAt }) => ({
      id,
      kind: KINDS.find((known) => known === kind) ?? "dictionary",
      name,
      deletedOn: dayAndMonth(deletedAt),
    }));
  });
}
