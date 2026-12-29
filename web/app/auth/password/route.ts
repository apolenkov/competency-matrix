import type { SignInRefusal } from "../../../contract/sign-in.ts";
import { clientAddress } from "../../../server/auth/client-address.ts";
import { signInWithPassword } from "../../../server/auth/password-sign-in.ts";
import { readForm } from "../../../server/auth/saml-form.ts";
import { readSettings } from "../../../server/settings.ts";
import { database } from "../../../server/store/database.ts";
import { answer, isOwnOrigin, sessionCookie } from "../respond.ts";

const FORBIDDEN = 403;
const DONE = 204;
const STATUS: Readonly<Record<SignInRefusal, number>> = { wrong: 401, locked: 429 };

/**
The page asks in the background, so that a refusal leaves the typed address where it stands.
*/
export async function POST(request: Request): Promise<Response> {
  const settings = readSettings();
  const isOwn = isOwnOrigin(request, settings);
  if (!isOwn) return answer(FORBIDDEN);
  const form = await readForm(request);
  const outcome = await signInWithPassword(await database(), {
    email: form.get("email") ?? "",
    password: form.get("password") ?? "",
    address: clientAddress(request, settings.trustedProxies),
  });
  return "key" in outcome
    ? answer(DONE, sessionCookie(outcome.key, settings))
    : answer(STATUS[outcome.problem]);
}
