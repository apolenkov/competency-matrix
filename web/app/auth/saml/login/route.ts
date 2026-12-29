import { startSignIn } from "../../../../server/auth/saml.ts";
import { samlRequestCookie } from "../../../../server/auth/saml-cookie.ts";
import { readSettings } from "../../../../server/settings.ts";
import { database } from "../../../../server/store/database.ts";
import { goTo } from "../../respond.ts";

const NOT_FOUND = 404;

export async function GET(request: Request): Promise<Response> {
  const settings = readSettings();
  if (settings.saml === undefined) return new Response(null, { status: NOT_FOUND });
  const from = new URL(request.url).searchParams.get("from");
  const { address, requestId } = await startSignIn(await database(), settings.saml, from);
  return goTo(address, settings, samlRequestCookie(requestId));
}
