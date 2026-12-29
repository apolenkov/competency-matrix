import "../../../ui/dictionaries/dictionaries.css";

import type { JSX } from "react";

import { Box, Lines, Repeat, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";
import { adminTabs } from "../../nav.ts";

/**
The reference books before their lines come: the same place for each of the tabs.
*/
export function BooksLoading({
  tab,
}: {
  readonly tab: Parameters<typeof adminTabs>[0];
}): JSX.Element {
  return (
    <ScreenSkeleton title="Справочники" tabs={adminTabs(tab)}>
      <main className="wrap">
        <Repeat count={2}>
          <section className="dg">
            <h3>
              <Box width="12rem" height="1lh" />
            </h3>
            <Lines row="dg-row" />
            <Box width="7rem" height="2.75rem" />
          </section>
        </Repeat>
      </main>
    </ScreenSkeleton>
  );
}
