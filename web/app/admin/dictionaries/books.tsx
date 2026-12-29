import "../../../ui/dictionaries/dictionaries.css";

import type { JSX } from "react";

import { dictionaries } from "../../../server/admin/dictionary-views.ts";
import { trashList } from "../../../server/admin/trash-list.ts";
import { database } from "../../../server/store/database.ts";
import { Refused } from "../../../ui/admin/refused.tsx";
import { DictionariesScreen } from "../../../ui/dictionaries/dictionaries-screen.tsx";
import { TAB_BOOKS } from "../../../ui/dictionaries/model.ts";
import { loadOrRefusal } from "../../load.ts";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";

/**
One tab of the reference books, the same page under each of its addresses.
*/
export async function booksPage(
  tab: "products" | "jobs" | "grades",
  isDeletedOpen = false,
): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, tab);
  const books = await loadOrRefusal(async () => {
    const client = await database();
    return { books: await dictionaries(client, viewer), deleted: await trashList(client, viewer) };
  });
  return typeof books === "string" ? (
    <Refused nav={nav} title="Справочники" text={books} />
  ) : (
    <DictionariesScreen
      isDeletedOpen={isDeletedOpen}
      kinds={TAB_BOOKS[tab]}
      {...books}
      nav={nav}
      viewerId={viewer.personId}
    />
  );
}
