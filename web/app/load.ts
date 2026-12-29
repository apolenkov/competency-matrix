import "server-only";

import { notFound } from "next/navigation";

import { Refusal } from "../server/refusal.ts";

/**
What a page of the administrator brings: the data, or the words of the refusal that the
screen then shows in its place.
*/
export async function loadOrRefusal<T>(load: () => Promise<T>): Promise<T | string> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof Refusal) return error.message;
    throw error;
  }
}

/**
One card opens for those who may see it: the server's refusal hides the page the same way
as an absent address, so nothing says whether the card exists.
*/
export async function openOrNotFound<T>(open: () => Promise<T>): Promise<T> {
  try {
    return await open();
  } catch (error) {
    if (error instanceof Refusal) notFound();
    throw error;
  }
}

/**
The address of a page of one card: the id of the route, as Next hands it over.
*/
export interface Address {
  readonly params: Promise<{ readonly id: string }>;
}
