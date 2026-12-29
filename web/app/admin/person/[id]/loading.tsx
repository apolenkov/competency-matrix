import "../../../../ui/admin/teams.css";
import "../../../../ui/person/person.css";

import type { JSX } from "react";

import { Box, Repeat, ScreenSkeleton } from "../../../../ui/shell/skeleton.tsx";

export default function PersonLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Карточка человека">
      <main className="wrap ad-page">
        <div className="tm-tools pf-tools">
          <Box width="9rem" height="2.75rem" />
          <Box width="7rem" height="2.75rem" />
        </div>
        <div className="card pad pf-form">
          <div className="pf-grid">
            <Repeat count={8}>
              <Box height="4.25rem" />
            </Repeat>
          </div>
        </div>
      </main>
    </ScreenSkeleton>
  );
}
