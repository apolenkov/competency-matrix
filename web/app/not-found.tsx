import Link from "next/link";
import type { JSX } from "react";

import { Band, type Nav } from "../ui/band.tsx";
import { navOf } from "./nav.ts";
import { viewer } from "./viewer.ts";

const STRANGER: Nav = { links: [], tabs: [], who: "" };

/**
One screen for an absent address and for a card the person may not see: nothing here tells which it was.
*/
export default async function NotFoundPage(): Promise<JSX.Element> {
  const signedIn = await viewer();
  return (
    <>
      <Band
        nav={signedIn === null ? STRANGER : navOf(signedIn, "nowhere")}
        crumbs={[]}
        title="Страница не найдена"
      />
      <main id="main-content" className="wrap">
        <Link href="/" className="btn" prefetch={false}>
          На главную
        </Link>
      </main>
    </>
  );
}
