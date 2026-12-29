import "../../../../ui/roles/roles.css";

import type { JSX } from "react";

import { PageHead } from "../../../../ui/shell/page-head.tsx";
import { Box, Repeat, ScreenSkeleton } from "../../../../ui/shell/skeleton.tsx";

export default function RoleLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Название роли" trail>
      <main className="wrap">
        <PageHead crumbs={[]}>
          <Box width="9rem" height="2.75rem" />
        </PageHead>
        <div className="rl-set">
          <Box width="65%" height="4.25rem" />
          <Box width="11rem" height="2.75rem" />
        </div>
        <Box width="70%" height="2lh" />
        <div className="rl-tps">
          <Repeat>
            <div className="rl-tp">
              <div className="rl-tphead">
                <Box width="60%" height="1.5rem" />
                <Box width="4rem" />
                <span className="rl-tpabout">
                  <Box width="80%" height="1lh" />
                </span>
              </div>
            </div>
          </Repeat>
        </div>
      </main>
    </ScreenSkeleton>
  );
}
