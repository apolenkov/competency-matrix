import { SESSION_COOKIE } from "../../../contract/session-cookie.ts";
import { isPasswordLength } from "../../../contract/sign-in.ts";
import { isLinkOpen, setPassword } from "../../../server/auth/password-link.ts";
import { cookiesOf } from "../../../server/auth/request-cookie.ts";
import { readForm } from "../../../server/auth/saml-form.ts";
import { readSettings } from "../../../server/settings.ts";
import { database } from "../../../server/store/database.ts";
import { answer, isOwnOrigin, sessionCookie } from "../respond.ts";

const SAVED = 200;
const DONE = 204;
const FORBIDDEN = 403;
/**
The one answer to a used, an expired and an unknown link.
*/
const GONE = 410;
const BAD_LENGTH = 422;

async function answerTo(request: Request): Promise<Response> {
  const form = await readForm(request);
  const token = form.get("token") ?? "";
  const password = form.get("password");
  const client = await database();
  if (password === null) return answer((await isLinkOpen(client, token)) ? DONE : GONE);
  if (!isPasswordLength(password)) return answer(BAD_LENGTH);
  const browserKeys = cookiesOf(request, SESSION_COOKIE);
  const owner = await setPassword(client, { token, password, browserKeys });
  return owner === null
    ? answer(GONE)
    : answer(SAVED, sessionCookie("", readSettings()), owner.email ?? "");
}

/**
Without a password it only tells whether the link still works; a saved one is answered with the address of the
person, for the form that comes next. The token comes in the body, never in the address, so no log of a server
keeps it.
*/
export async function POST(request: Request): Promise<Response> {
  return isOwnOrigin(request, readSettings()) ? answerTo(request) : answer(FORBIDDEN);
}
