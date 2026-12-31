import Link from "next/link";
import type { JSX, ReactNode } from "react";

import { Icon } from "./picker/icon.tsx";
import { type SectionTab, SectionTabs } from "./shell/section-tabs.tsx";
import { TopBar } from "./shell/top-bar.tsx";

interface NavLinkProperties {
  readonly title: string;
  readonly href: string;
  readonly active: boolean;
}

export interface Nav {
  readonly links: readonly NavLinkProperties[];
  /**
  The tabs inside the lit section; empty where a screen stands on its own.
  */
  readonly tabs: readonly SectionTab[];
  /**
  Empty before the sign-in: then there is nothing to sign out of.
  */
  readonly who: string;
  readonly cardHref?: string;
}

/**
One step of the way to the screen; only the last one has no address.
*/
interface Crumb {
  readonly title: string;
  readonly href?: string;
}

export interface BandProperties {
  readonly nav: Nav;
  /**
  The way to the screen, in the same line above the title: only when there is a step above,
  so a top screen passes nothing; the line keeps its room everywhere and the heads stay one height.
  */
  readonly crumbs: readonly Crumb[];
  /**
  The name of the screen: every screen has one, so the head of the band never changes shape.
  */
  readonly title: string;
  /**
  A short note beside the title; it goes under the title when the line has no room for both.
  */
  readonly sub?: ReactNode;
}

function Crumbs({ items }: { readonly items: readonly Crumb[] }): JSX.Element {
  return (
    <nav className="crumbs" aria-label="Хлебные крошки">
      {items.map(({ title, href }, index) => (
        // The same title may stand in two screens of one path, so the place in the way numbers them.
        <span key={`${String(index)} ${title}`} className="crumb">
          {index > 0 && <Icon shape="right" />}
          {href === undefined ? (
            <span aria-current="page">{title}</span>
          ) : (
            <Link href={href}>{title}</Link>
          )}
        </span>
      ))}
    </nav>
  );
}

/**
The head of every screen: the low navy bar, then the way and the title at one place everywhere.
*/
export function Band({ nav, crumbs, title, sub }: BandProperties): JSX.Element {
  return (
    <header className="band">
      <div className="band-bar">
        <div className="wrap">
          <TopBar {...nav} />
        </div>
      </div>
      <div className="wrap head">
        <Crumbs items={crumbs} />
        <div className="head-line">
          <h1>{title}</h1>
          {sub !== undefined && <p className="sub">{sub}</p>}
        </div>
        <SectionTabs tabs={nav.tabs} />
      </div>
    </header>
  );
}
