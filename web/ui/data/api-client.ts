import { createTRPCClient, httpLink, routerType } from "@trpc/client";

import { PERSON_HEADER } from "../../contract/sheet.ts";
import type { AppRouter } from "../../server/api/router.ts";

function trpcClient(viewerId: string) {
  return createTRPCClient({
    router: routerType<AppRouter>(),
    links: [httpLink({ url: "/api/trpc", headers: { [PERSON_HEADER]: viewerId } })],
  });
}

export type ApiClient = ReturnType<typeof trpcClient>;

/**
The browser client of the router: every page opened by one person sends their own name.
*/
export function createApi(viewerId: string): ApiClient {
  return trpcClient(viewerId);
}
