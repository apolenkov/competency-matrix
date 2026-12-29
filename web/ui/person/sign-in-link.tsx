"use client";

import { type JSX, useState } from "react";

import { Problem } from "../admin/problem.tsx";
import type { ScreenActions } from "../admin/use-screen-actions.ts";

const COPY = "Скопировать";
const COPIED = "Скопировано";
const COPY_BY_HAND = "Выделите и скопируйте";

export interface SignInLink {
  /**
  Pressed once at least and not closed since: then the card shows the answer or the refusal.
  */
  readonly isAsked: boolean;
  /**
  The whole address; empty until the server has made it. It is kept nowhere but here.
  */
  readonly address: string;
  readonly ask: () => void;
  readonly close: () => void;
}

export function useSignInLink(control: ScreenActions, personId: string): SignInLink {
  const [isAsked, setAsked] = useState(false);
  const [address, setAddress] = useState("");
  const ask = async (): Promise<void> => {
    setAsked(true);
    setAddress("");
    await control.didAct(async (api) => {
      const path = await api.createSignInLink.mutate({ personId });
      setAddress(new URL(path, globalThis.location.origin).href);
    });
  };
  return {
    isAsked,
    address,
    ask: () => {
      void ask();
    },
    close: () => {
      setAsked(false);
      setAddress("");
    },
  };
}

/**
Without a secure address the browser gives no clipboard: the words then ask to copy by hand.
*/
async function copyWords(address: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(address);
    return COPIED;
  } catch {
    return COPY_BY_HAND;
  }
}

function CopyButton({ address }: { readonly address: string }): JSX.Element {
  const [copyLabel, setCopyLabel] = useState(COPY);
  const copy = async (): Promise<void> => {
    setCopyLabel(await copyWords(address));
  };
  return (
    <button
      type="button"
      className="btn p"
      aria-live="polite"
      onClick={() => {
        void copy();
      }}
    >
      {copyLabel}
    </button>
  );
}

interface CardProperties {
  readonly link: SignInLink;
  readonly problem: string;
}

/**
The answer to the button of the link: the address, seen once, or the words why there is none.
*/
export function SignInLinkCard({ link, problem }: CardProperties): JSX.Element | null {
  if (!link.isAsked) return null;
  return (
    <>
      <Problem text={problem} />
      {link.address !== "" && (
        <section className="card pad pf-link" aria-label="Ссылка для входа">
          <h2>Ссылка для входа</h2>
          <code className="pf-address">{link.address}</code>
          <p className="sub">
            Передайте человеку. Ссылка работает 7 дней и один раз, прежняя больше не действует.
            Закроете — адрес больше не показать, можно только создать новый.
          </p>
          <div className="pf-link-acts">
            {/* Another link means another address to copy, so the word on the button starts anew. */}
            <CopyButton key={link.address} address={link.address} />
            <button type="button" className="btn" onClick={link.close}>
              Закрыть
            </button>
          </div>
        </section>
      )}
    </>
  );
}
