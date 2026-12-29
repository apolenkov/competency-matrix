import "../../../ui/roles/roles.css";

import type { JSX } from "react";

import { roleList, skillList } from "../../../server/admin/catalog-views.ts";
import { dictionaries } from "../../../server/admin/dictionary-views.ts";
import { suggestionQueue } from "../../../server/admin/suggestions.ts";
import { trashList } from "../../../server/admin/trash-list.ts";
import { database } from "../../../server/store/database.ts";
import { Refused } from "../../../ui/admin/refused.tsx";
import { RolesList } from "../../../ui/roles/roles-list.tsx";
import { loadOrRefusal } from "../../load.ts";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";

export default async function AdminRolesPage(): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "roles");
  const loaded = await loadOrRefusal(async () => {
    const client = await database();
    return {
      rows: await roleList(client, viewer),
      queue: await suggestionQueue(client, viewer),
      books: await dictionaries(client, viewer),
      skills: await skillList(client, viewer),
      deleted: await trashList(client, viewer),
    };
  });
  return typeof loaded === "string" ? (
    <Refused nav={nav} title="Справочники" text={loaded} />
  ) : (
    <RolesList {...loaded} nav={nav} viewerId={viewer.personId} />
  );
}
