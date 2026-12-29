"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { isAnswered, useScreenActions } from "../admin/use-screen-actions.ts";
import type { ApiClient } from "./api-client.ts";

type Act = (work: (api: ApiClient) => Promise<unknown>) => Promise<void>;

/**
An action of a list that other windows change too. It ends when the fresh data stands on the screen, so the form
closes over the new rows. A refusal rejects with its words and keeps the form open. The refusal of the server
itself mostly means that the screen is out of date, so it brings the fresh rows as well. Without a sign-in or
a connection the fresh page would take away everything written on this one.
*/
export function useFreshAction(viewerId: string): Act {
  const router = useRouter();
  const { busy, refusalOf } = useScreenActions(viewerId);
  const waiting = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (busy) return;
    for (const settle of waiting.current.splice(0)) settle();
  }, [busy]);
  return async (work) => {
    const refusal = await refusalOf(work);
    if (refusal !== null) {
      if (isAnswered(refusal)) router.refresh();
      throw new Error(refusal.words);
    }
    await new Promise<void>((resolve) => {
      waiting.current.push(resolve);
    });
  };
}
