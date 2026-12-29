import { useState, useSyncExternalStore } from "react";

import { mailIn } from "../../contract/sign-in.ts";

function onHashChange(change: () => void): () => void {
  globalThis.addEventListener("hashchange", change);
  return () => {
    globalThis.removeEventListener("hashchange", change);
  };
}

/**
What stands after the # of the address. Null on the server: a browser never sends that part.
*/
export function useHash(): string | null {
  return useSyncExternalStore(
    onHashChange,
    () => globalThis.location.hash.slice(1),
    () => null,
  );
}

function readOnce(): () => string {
  let mail: string | undefined;
  return () => {
    mail ??= mailIn(globalThis.location.hash);
    return mail;
  };
}

/**
The address brought from the page of a new password. Read once: a later # must not touch what the person has typed.
*/
export function useBroughtMail(): string {
  const [read] = useState(readOnce);
  return useSyncExternalStore(onHashChange, read, () => "");
}
