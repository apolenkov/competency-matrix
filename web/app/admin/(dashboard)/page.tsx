import type { JSX } from "react";

import { peopleList } from "../../../server/people-list/people-list.ts";
import { database } from "../../../server/store/database.ts";
import { PeriodControl } from "../../../ui/admin/period-control.tsx";
import { PeriodView } from "../../../ui/admin/period-view.tsx";
import { Refused } from "../../../ui/admin/refused.tsx";
import { Band } from "../../../ui/band.tsx";
import { loadOrRefusal } from "../../load.ts";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";

export default async function AdminPeriodPage(): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "period");
  const list = await loadOrRefusal(async () => peopleList(await database(), viewer, "summary"));
  if (typeof list === "string") return <Refused nav={nav} title="Дашборд" text={list} />;
  const { period, hasPastResults, rows } = list;
  const sub = period === null ? "Сейчас оценки не собирают." : "Кто оценён, а кто ещё нет";
  return (
    <>
      <Band nav={nav} crumbs={[]} title="Дашборд" sub={sub} />
      {period === null ? (
        <main id="main-content" className="wrap ad-page">
          <PeriodControl period={null} viewerId={viewer.personId} hasPastResults={hasPastResults} />
        </main>
      ) : (
        <PeriodView period={period} rows={rows} viewerId={viewer.personId} />
      )}
    </>
  );
}
