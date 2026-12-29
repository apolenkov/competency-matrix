import { cookies } from "next/headers";

import { SIGN_IN_PAGE } from "../../../contract/return-path.ts";
import { SESSION_COOKIE } from "../../../contract/session-cookie.ts";
import { endSessions } from "../../../server/auth/session.ts";
import { readSettings } from "../../../server/settings.ts";
import { database } from "../../../server/store/database.ts";
import { goTo, isOwnOrigin, sessionCookie } from "../respond.ts";

const FORBIDDEN = 403;

export async function POST(request: Request): Promise<Response> {
  const settings = readSettings();
  if (!isOwnOrigin(request, settings)) return new Response(null, { status: FORBIDDEN });
  const jar = await cookies();
  const key = jar.get(SESSION_COOKIE)?.value;
  if (key !== undefined) await endSessions(await database(), [key]);
  return goTo(SIGN_IN_PAGE, settings, sessionCookie("", settings));
}
