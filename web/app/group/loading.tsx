import "./group.css";

import type { JSX } from "react";

import { Box, Repeat, ScreenSkeleton } from "../../ui/shell/skeleton.tsx";

export default function GroupLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Моя команда">
      <main className="wrap">
        <div className="card">
          <Repeat>
            <div className="li grp-row">
              <span className="person">
                <Box width="2.25rem" height="2.25rem" />
                <Box width="60%" />
              </span>
              <span className="sub">
                <Box width="45%" height="1lh" />
              </span>
              <span className="grp-mark">
                <Box width="7rem" height="1lh" />
              </span>
              <span className="grp-open">
                <Box width="1rem" />
              </span>
            </div>
          </Repeat>
        </div>
      </main>
    </ScreenSkeleton>
  );
}
