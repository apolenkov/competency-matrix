import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { PERSON_HEADER } from "../../../../contract/sheet.ts";
import { appRouter } from "../../../../server/api/router.ts";
import { readSettings } from "../../../../server/settings.ts";
import { database } from "../../../../server/store/database.ts";
import { isOwnOrigin } from "../../../auth/respond.ts";
import { viewer } from "../../../viewer.ts";

const FORBIDDEN = 403;

/**
Every procedure changes something, so there is no GET.
*/
export async function POST(request: Request): Promise<Response> {
  if (!isOwnOrigin(request, readSettings())) return new Response(null, { status: FORBIDDEN });
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: request,
    router: appRouter,
    createContext: async () => ({
      client: await database(),
      viewer: await viewer(),
      pageOwner: request.headers.get(PERSON_HEADER),
    }),
    onError: ({ path, error }) => {
      // The text of an error may hold values from the database, so only its kind is written.
      console.error("api", path, error.code, error.cause?.name);
    },
  });
}
