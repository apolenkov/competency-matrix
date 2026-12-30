import type { JSX } from "react";

import { Band, type Nav } from "../band.tsx";

export interface RefusedProperties {
  readonly nav: Nav;
  readonly title: string;
  readonly text: string;
}

/**
A page the server refused: its words only, without any data of the screen.
The refusal is a top screen: no step stands above it, so the crumb line stays empty.
*/
export function Refused({ nav, title, text }: RefusedProperties): JSX.Element {
  return (
    <>
      <Band nav={nav} crumbs={[]} title={title} />
      <main id="main-content" className="wrap">
        <p className="say" role="alert">
          {text}
        </p>
      </main>
    </>
  );
}
