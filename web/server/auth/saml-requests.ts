import type { CacheProvider } from "@node-saml/node-saml";

import { returnPath, START_PAGE } from "../../contract/return-path.ts";
import type { PrismaClient } from "../../generated/client.ts";

const MINUTES = 10;
const MS_IN_MINUTE = 60_000;

/**
How long a person may stay on the page of the provider.
*/
export const REQUEST_LIFETIME_MS = MINUTES * MS_IN_MINUTE;

function oldest(): Date {
  return new Date(Date.now() - REQUEST_LIFETIME_MS);
}

/**
The page asked for by the browser that began this request. Read it before the answer is checked: the answer uses
the request up.
*/
export async function returnOf(client: PrismaClient, id: string | undefined): Promise<string> {
  if (id === undefined) return START_PAGE;
  const request = await client.samlRequest.findUnique({
    where: { id, createdAt: { gt: oldest() } },
    select: { returnTo: true },
  });
  return returnPath(request?.returnTo);
}

/**
Sent requests live in the database: Next.js builds the two routes apart, and a restart must not break a sign-in.
*/
export function samlRequests(client: PrismaClient, returnTo: string = START_PAGE): CacheProvider {
  async function getAsync(id: string): Promise<string | null> {
    const request = await client.samlRequest.findUnique({
      where: { id, createdAt: { gt: oldest() } },
    });
    return request?.value ?? null;
  }
  return {
    getAsync,
    saveAsync: async (id, value) => {
      const createdAt = new Date();
      await client.samlRequest.deleteMany({ where: { createdAt: { lt: oldest() } } });
      await client.samlRequest.create({ data: { id, value, returnTo, createdAt } });
      return { value, createdAt: createdAt.getTime() };
    },
    removeAsync: async (id) => {
      if (id === null) return null;
      const { count } = await client.samlRequest.deleteMany({ where: { id } });
      return count === 1 ? id : null;
    },
    // Of two equal answers at once only one deletes the row, so only one is accepted.
    consumeAsync: async (id) => {
      const value = await getAsync(id);
      const { count } = await client.samlRequest.deleteMany({ where: { id } });
      return count === 1 ? value : null;
    },
  };
}
