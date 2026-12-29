import "../../../ui/roles/roles.css";

import type { JSX } from "react";

import { PageHead } from "../../../ui/shell/page-head.tsx";
import { Box, Repeat, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";
import { adminTabs } from "../../nav.ts";

function RoleRow(): JSX.Element {
  return (
    <tr>
      <td>
        <Box width="80%" height="2.75rem" />
      </td>
      <Repeat count={2}>
        <td>
          <Box width="3rem" height="1lh" />
        </td>
      </Repeat>
      <td>
        <Box width="1rem" />
      </td>
    </tr>
  );
}

export default function RolesLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Справочники" tabs={adminTabs("roles")}>
      <main className="wrap">
        <PageHead crumbs={[]}>
          <Box width="9rem" height="2.75rem" />
        </PageHead>
        <div className="card rl-wrap">
          <table className="rl-table">
            <thead>
              <tr>
                <Repeat count={4}>
                  <th>
                    <Box height="1lh" />
                  </th>
                </Repeat>
              </tr>
            </thead>
            <tbody>
              <Repeat>
                <RoleRow />
              </Repeat>
            </tbody>
          </table>
        </div>
      </main>
    </ScreenSkeleton>
  );
}
