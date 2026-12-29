import "../../../ui/admin/admin.css";

import type { JSX } from "react";

import { LogRows, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";

export default function JournalLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Мой журнал">
      <main className="wrap ad-page">
        <section className="card">
          <LogRows />
        </section>
      </main>
    </ScreenSkeleton>
  );
}
