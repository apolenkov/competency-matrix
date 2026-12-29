import { SESSION_COOKIE } from "../../contract/session-cookie.ts";
import { SESSION_SECONDS } from "../../server/auth/session.ts";
import type { Settings } from "../../server/settings.ts";

const SEE_OTHER = 303;

/**
303 turns the form into a plain visit: with 307 the browser would send the form again.
*/
export function goTo(path: string, { appUrl }: Settings, cookie?: string): Response {
  const headers = new Headers({
    location: new URL(path, appUrl).href,
    "cache-control": "no-store",
  });
  if (cookie !== undefined) headers.set("set-cookie", cookie);
  return new Response(null, { status: SEE_OTHER, headers });
}

/**
An answer to a page that asks in the background: the status says it all, but for a rare word beside it.
*/
export function answer(status: number, cookie?: string, text: string | null = null): Response {
  const headers = new Headers({ "cache-control": "no-store" });
  if (cookie !== undefined) headers.set("set-cookie", cookie);
  return new Response(text, { status, headers });
}

/**
An empty key signs the person out.
*/
export function sessionCookie(key: string, { appUrl }: Settings): string {
  return [
    `${SESSION_COOKIE}=${key}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${key === "" ? 0 : SESSION_SECONDS}`,
    ...(appUrl.protocol === "https:" ? ["Secure"] : []),
  ].join("; ");
}

/**
A form on another site cannot act for the person.
*/
export function isOwnOrigin(request: Request, { appUrl }: Settings): boolean {
  return request.headers.get("origin") === appUrl.origin;
}
