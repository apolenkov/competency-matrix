import "./own-card.css";

import type { JSX } from "react";

import { Box, Repeat, ScreenSkeleton } from "../../../ui/shell/skeleton.tsx";

export default function CardLoading(): JSX.Element {
  return (
    <ScreenSkeleton title="Моя карточка">
      <main className="wrap">
        <section className="card own-card">
          <div>
            <div className="own-card-name">
              <Box width="75%" height="0.85em" />
            </div>
            <div className="own-card-position">
              <Box width="65%" height="0.85em" />
            </div>
          </div>
          <div className="own-card-facts">
            <Repeat count={3}>
              <div className="own-card-fact">
                <div className="own-card-caption">
                  <Box width="5rem" height="0.85em" />
                </div>
                <div className="own-card-value">
                  <Box width="65%" height="0.85em" />
                </div>
              </div>
            </Repeat>
          </div>
        </section>
      </main>
    </ScreenSkeleton>
  );
}
