import "../../../ui/admin/teams.css";

import type { JSX } from "react";

import { teamsOverview } from "../../../server/admin/teams.ts";
import { database } from "../../../server/store/database.ts";
import { Refused } from "../../../ui/admin/refused.tsx";
import { TeamsScreen } from "../../../ui/admin/teams-screen.tsx";
import { loadOrRefusal } from "../../load.ts";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";

export default async function AdminTeamsPage(): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "teams");
  const overview = await loadOrRefusal(async () => teamsOverview(await database(), viewer));
  return typeof overview === "string" ? (
    <Refused nav={nav} title="Люди" text={overview} />
  ) : (
    <TeamsScreen overview={overview} nav={nav} viewerId={viewer.personId} />
  );
}
