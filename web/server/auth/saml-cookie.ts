import { cookiesOf } from "./request-cookie.ts";
import { REQUEST_LIFETIME_MS } from "./saml-requests.ts";

const NAME = "matrix_saml_request";
const MS = 1000;

/**
Ties the answer to the browser that began the sign-in: without it a person could be led into the account of
someone else. The answer comes as a form from another site, and only SameSite=None lets the cookie through.
An empty number removes the cookie.
*/
export function samlRequestCookie(requestId: string): string {
  const seconds = requestId === "" ? 0 : REQUEST_LIFETIME_MS / MS;
  return [
    `${NAME}=${requestId}`,
    "Path=/auth/saml",
    "HttpOnly",
    "Secure",
    "SameSite=None",
    `Max-Age=${seconds}`,
  ].join("; ");
}

/**
The number of the request this browser began. Two cookies of one name mean that one of them is planted.
*/
export function samlRequestOf(request: Request): string | undefined {
  const [found, ...others] = cookiesOf(request, NAME);
  return others.length > 0 ? undefined : found;
}
