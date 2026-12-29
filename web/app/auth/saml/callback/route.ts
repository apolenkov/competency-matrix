import {
  afterSignIn,
  SIGN_IN_PAGE,
  START_PAGE,
  withReturn,
} from "../../../../contract/return-path.ts";
import {
  isOfAnotherRequest,
  type SignInOutcome,
  signInWithSaml,
} from "../../../../server/auth/saml.ts";
import { samlRequestCookie, samlRequestOf } from "../../../../server/auth/saml-cookie.ts";
import { readSamlForm } from "../../../../server/auth/saml-form.ts";
import { returnOf } from "../../../../server/auth/saml-requests.ts";
import { readSettings, type SamlSettings, type Settings } from "../../../../server/settings.ts";
import { database } from "../../../../server/store/database.ts";
import { goTo, sessionCookie } from "../../respond.ts";

const NOT_FOUND = 404;

interface Reply {
  readonly outcome: SignInOutcome;
  /**
  The page asked for before the visit to the provider.
  */
  readonly returnTo: string;
  /**
  The request of the cookie still waits for its own answer.
  */
  readonly isWaiting: boolean;
}

async function replyOf(request: Request, saml: SamlSettings): Promise<Reply> {
  const client = await database();
  const requestId = samlRequestOf(request);
  const text = await readSamlForm(request);
  // Nobody knows whose answer it was, so the request of the cookie keeps waiting.
  if (text === null) {
    return { outcome: { problem: "failed" }, returnTo: START_PAGE, isWaiting: true };
  }
  const asked = await returnOf(client, requestId);
  const answer = { text, requestId };
  const isWaiting = isOfAnotherRequest(answer);
  const outcome = await signInWithSaml(client, saml, answer);
  return { outcome, returnTo: isWaiting ? START_PAGE : asked, isWaiting };
}

function responseTo({ outcome, returnTo }: Omit<Reply, "isWaiting">, settings: Settings): Response {
  if ("key" in outcome) {
    return goTo(afterSignIn(returnTo), settings, sessionCookie(outcome.key, settings));
  }
  console.error(`SAML sign-in refused: ${outcome.problem}`);
  return goTo(withReturn(`${SIGN_IN_PAGE}?problem=${outcome.problem}`, returnTo), settings);
}

/**
The form comes from the site of the provider, so its origin is not ours; the signature and the cookie prove it.
*/
export async function POST(request: Request): Promise<Response> {
  const settings = readSettings();
  if (settings.saml === undefined) return new Response(null, { status: NOT_FOUND });
  const { isWaiting, ...reply } = await replyOf(request, settings.saml);
  const response = responseTo(reply, settings);
  if (!isWaiting) response.headers.append("set-cookie", samlRequestCookie(""));
  return response;
}
