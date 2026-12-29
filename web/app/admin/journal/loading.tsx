import "./journal.css";

import type { JSX } from "react";

import { Box, LogRows, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";

export default function JournalLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Журнал" sub="Записей: 100.">
      <main className="wrap ad-page">
        <section className="card pad">
          <div className="jn-filters">
            <span className="sk-pick">
              <Box width="5rem" height="1lh" />
              <Box height="2.75rem" />
            </span>
            <span className="sk-pick">
              <Box width="6rem" height="1lh" />
              <Box height="2.75rem" />
            </span>
            <span className="link sk-ink">Только действия</span>
          </div>
          <LogRows />
        </section>
      </main>
    </ScreenSkeleton>
  );
}
