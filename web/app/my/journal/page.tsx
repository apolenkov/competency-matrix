import "../../../ui/admin/admin.css";

import Link from "next/link";
import type { JSX } from "react";

import { personalJournalScreen } from "../../../server/person/my-card.ts";
import { database } from "../../../server/store/database.ts";
import { JournalList } from "../../../ui/admin/journal-list.tsx";
import { Band } from "../../../ui/band.tsx";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";

export default async function MyJournalPage(): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const { entries, hasSheet } = await personalJournalScreen(await database(), viewer);
  return (
    <>
      <Band nav={navOf(viewer, "my-journal")} crumbs={[]} title="Мой журнал" />
      {/* The ad-page class takes away the browser's list indent: the lines stand as in the
          journal of the card. */}
      <main id="main-content" className="wrap ad-page">
        {hasSheet && (
          <Link className="btn" href="/my/rating#sheet-history">
            История самооценки
          </Link>
        )}
        <section className="card">
          <JournalList entries={entries} limit={entries.length} />
        </section>
      </main>
    </>
  );
}
