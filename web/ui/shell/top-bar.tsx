"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { JSX } from "react";
import { useEffect, useEffectEvent, useState } from "react";

import type { Nav } from "../band.tsx";
import { Icon } from "../picker/icon.tsx";
import { KeepCurrent } from "./keep-current.tsx";

type SectionLink = Nav["links"][number];

/**
A press on a link is held back to ask about unsaved changes: the menu folds, or it would cover the question.
*/
export const LEAVE_HELD = "leave-held";

function useFold(fold: () => void): void {
  const folded = useEffectEvent(fold);
  useEffect(() => {
    const listen = (): void => {
      folded();
    };
    globalThis.addEventListener(LEAVE_HELD, listen);
    return () => {
      globalThis.removeEventListener(LEAVE_HELD, listen);
    };
  }, []);
}

function NavLink({ title, href, active }: SectionLink): JSX.Element {
  return (
    <Link href={href} aria-current={active ? "page" : undefined}>
      {title}
    </Link>
  );
}

function Me({
  who,
  cardHref,
}: {
  readonly who: string;
  readonly cardHref: string | undefined;
}): JSX.Element {
  return (
    <div className="me">
      {cardHref === undefined ? (
        <span className="who">{who}</span>
      ) : (
        <Link className="who" href={cardHref}>
          {who}
        </Link>
      )}
      <form method="post" action="/auth/sign-out">
        <button type="submit" className="btn slim">
          Выйти
        </button>
      </form>
    </div>
  );
}

// The menu button shows on a narrow screen only, where the line of sections folds away.
function MenuButton({
  isOpen,
  onToggle,
}: {
  readonly isOpen: boolean;
  readonly onToggle: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="burger"
      aria-expanded={isOpen}
      aria-controls="sections"
      onClick={onToggle}
    >
      <Icon shape={isOpen ? "close" : "menu"} />
      {isOpen ? "Закрыть" : "Меню"}
    </button>
  );
}

/**
The top line of the head: the name of the app, the line of sections with the lit one under a
white line, and the person. On a narrow screen the line of sections folds away under the menu
button, the way the mockup does it; the menu remembers the address it was opened on, so a new
screen finds it folded.
*/
export function TopBar({ links, who, cardHref }: Nav): JSX.Element {
  const path = usePathname();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const isOpen = openedOn === path;
  useFold(() => {
    setOpenedOn(null);
  });
  return (
    <div className={isOpen ? "top open" : "top"}>
      <span className="brand">Матрица компетенций</span>
      {links.length > 0 && (
        <MenuButton
          isOpen={isOpen}
          onToggle={() => {
            setOpenedOn(isOpen ? null : path);
          }}
        />
      )}
      <nav id="sections" className="nav" aria-label="Разделы">
        {links.map((link) => (
          <NavLink key={link.href} {...link} />
        ))}
        <KeepCurrent />
        {who !== "" && <Me who={who} cardHref={cardHref} />}
      </nav>
    </div>
  );
}
