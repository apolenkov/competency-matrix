import "../../../ui/admin/summary.css";

import type { JSX } from "react";

import { Box, Lines, Repeat, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";

export default function DashboardLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Дашборд" sub="Кто оценён, а кто ещё нет">
      <main className="wrap">
        <section className="card pad sum-total">
          <h2 className="sk-ink">Оценены 4 из 7</h2>
          <span className="pr">
            <Box />
          </span>
        </section>
        <div className="sum-grid">
          <Repeat count={3}>
            <section className="card pad sum-team">
              <Box width="60%" height="1.5rem" />
              <div className="sum-members">
                <Lines row="sum-member" />
              </div>
            </section>
          </Repeat>
        </div>
      </main>
    </ScreenSkeleton>
  );
}
