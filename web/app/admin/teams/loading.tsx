import "../../../ui/admin/teams.css";
import "../../../ui/people/people.css";

import type { JSX } from "react";

import { Box, Lines, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";
import { adminTabs } from "../../nav.ts";

export default function TeamsLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Люди" tabs={adminTabs("teams")}>
      <main className="wrap pl-page">
        <div className="pl-tools tm-top">
          <span className="btn sk-ink">+ Новый человек</span>
          <span className="btn sk-ink">+ Новая команда</span>
        </div>
        <section className="card pl-group tm-team">
          <div className="tm-head">
            <Box width="12rem" height="2.75rem" />
          </div>
          <Lines />
        </section>
      </main>
    </ScreenSkeleton>
  );
}
