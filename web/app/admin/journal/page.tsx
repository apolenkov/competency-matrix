import type { JSX } from "react";

import { journalView } from "../../../server/admin/journal.ts";
import { filterOf } from "../../../server/admin/journal-filter.ts";
import { Refusal } from "../../../server/refusal.ts";
import { database } from "../../../server/store/database.ts";
import { Refused } from "../../../ui/admin/refused.tsx";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";
import { JournalScreenView } from "./screen.tsx";

type Query = Parameters<typeof filterOf>[0];

/**
The server looks for what is chosen, so that old entries are found too.
*/
async function loadJournal(viewer: Awaited<ReturnType<typeof requireViewer>>, query: Query) {
  try {
    return await journalView(await database(), viewer, filterOf(query));
  } catch (error) {
    if (error instanceof Refusal) return error.message;
    throw error;
  }
}

export default async function AdminJournalPage({
  searchParams,
}: {
  readonly searchParams: Promise<Query>;
}): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "journal");
  const screen = await loadJournal(viewer, await searchParams);
  return typeof screen === "string" ? (
    <Refused nav={nav} title="Журнал" text={screen} />
  ) : (
    <JournalScreenView screen={screen} nav={nav} />
  );
}
