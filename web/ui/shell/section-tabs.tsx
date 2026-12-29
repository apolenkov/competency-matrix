import "./section-tabs.css";

import Link from "next/link";
import type { JSX } from "react";

export interface SectionTab {
  readonly title: string;
  readonly href: string;
  readonly active: boolean;
}

export interface SectionTabsProperties {
  readonly tabs: readonly SectionTab[];
}

/**
The tabs inside one section of the menu: plain links under the title of the screen, the
current one answering with aria-current. The line stands on every screen, empty where a
section has no tabs, the way the crumb line does: the title of every screen keeps one
height. On a phone the tabs that find no room take the next line.
*/
export function SectionTabs({ tabs }: SectionTabsProperties): JSX.Element {
  return (
    <nav className="tabs" aria-label="Подраздел">
      {tabs.map(({ title, href, active }) => (
        <Link key={href} href={href} aria-current={active ? "page" : undefined}>
          {title}
        </Link>
      ))}
    </nav>
  );
}
