import "./shell.css";

import Link from "next/link";
import type { JSX, ReactNode } from "react";

import { Icon } from "../picker/icon.tsx";

interface Crumb {
  readonly label: string;
  /**
  Absent for the current place.
  */
  readonly href?: string;
}

export interface PageHeadProperties {
  /**
  The list this screen was opened from; the way back stands as a button on the left.
  */
  readonly back?: { readonly href: string; readonly label: string };
  readonly crumbs: readonly Crumb[];
  /**
  The one main button of the screen.
  */
  readonly action?: ReactNode;
  /**
  Icons after the main button.
  */
  readonly children?: ReactNode;
}

/**
The way to the screen: every step is a link, only the last place speaks as the screen title.
*/
function Way({ crumbs }: { readonly crumbs: readonly Crumb[] }): JSX.Element {
  return (
    <nav className="crumb" aria-label="Путь">
      {crumbs.map(({ label, href }, index) => (
        // The same name may stand in two steps of one way, so the place in the way numbers them.
        <span className="cpart" key={`${String(index)} ${label}`}>
          {index > 0 ? (
            <span className="csep" aria-hidden="true">
              <Icon shape="right" />
            </span>
          ) : null}
          {href === undefined ? (
            <span className="cnow">{label}</span>
          ) : (
            <Link href={href}>{label}</Link>
          )}
        </span>
      ))}
    </nav>
  );
}

/**
The head of a screen: the path on the left, the main button and the icons on the right.
*/
export function PageHead({ crumbs, back, action, children }: PageHeadProperties): JSX.Element {
  return (
    <div className="hdr">
      {back === undefined ? (
        <Way crumbs={crumbs} />
      ) : (
        <Link className="btn" href={back.href}>
          ← {back.label}
        </Link>
      )}
      <div className="hact">
        {action}
        {children}
      </div>
    </div>
  );
}
