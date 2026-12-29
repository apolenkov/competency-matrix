import type { JSX } from "react";

import { peopleList } from "../../../server/people-list/people-list.ts";
import { database } from "../../../server/store/database.ts";
import { Refused } from "../../../ui/admin/refused.tsx";
import { PeopleScreen } from "../../../ui/people/people-screen.tsx";
import { loadOrRefusal } from "../../load.ts";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";

export default async function AdminPeoplePage(): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "people");
  const list = await loadOrRefusal(async () => peopleList(await database(), viewer));
  return typeof list === "string" ? (
    <Refused nav={nav} title="Люди" text={list} />
  ) : (
    <PeopleScreen list={list} nav={nav} viewerId={viewer.personId} />
  );
}
