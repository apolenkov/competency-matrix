import "../../../ui/people/people.css";
import "../../../ui/people/people-phone.css";

import type { JSX } from "react";

import { GROUPS } from "../../../ui/people/grouping.ts";
import { Box, Repeat, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";
import { adminTabs } from "../../nav.ts";

function Toolbar(): JSX.Element {
  return (
    <div className="card pad pl-bar">
      <div className="pl-find">
        <Box width="100%" height="max(2.75rem, 44px)" />
      </div>
      <div className="pl-switch">
        {GROUPS.map(([key, title]) => (
          <span key={key} className="btn sk-ink">
            {title}
          </span>
        ))}
      </div>
      <span className="btn pl-more" />
      <div className="pl-filters">
        <Box width="12rem" height="2.75rem" />
        <Box width="14rem" height="2.75rem" />
      </div>
      <div className="pl-tools">
        <span className="btn sk-ink">
          +<span className="pl-word"> Новый человек</span>
        </span>
      </div>
    </div>
  );
}

export default function PeopleLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Люди" sub="Оценены 4 из 7" tabs={adminTabs("people")}>
      <main className="wrap pl-page pl-people">
        <Toolbar />
        <section className="card pl-group">
          <div className="pl-line pl-labels">
            <Repeat count={4}>
              <Box width="5rem" height="1lh" />
            </Repeat>
          </div>
          <Repeat>
            <div className="pl-row">
              <div className="pl-line">
                <div className="person">
                  <Box width="10rem" height="2.25rem" />
                </div>
                <Box width="12rem" />
                <span className="pl-products">
                  <Box width="6rem" />
                </span>
                <Box width="5rem" />
              </div>
            </div>
          </Repeat>
        </section>
      </main>
    </ScreenSkeleton>
  );
}
